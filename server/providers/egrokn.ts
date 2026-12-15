import type { Attraction } from '../dataLayer.js'
import { cached, fetchWithTimeout } from './common.js'

type EgroknCoords = {
  selfCoord?: Array<{ x?: string | number; y?: string | number; point?: string }>
  center?: { x?: string | number; y?: string | number }
}

type EgroknGeneral = {
  id?: string | number
  name?: string
  region?: { value?: string }
  address?: Record<string, unknown>
  coords?: EgroknCoords
  objectType?: { value?: string }
  heritageType?: { value?: string }
  categoryType?: { value?: string }
}

type EgroknRecord = {
  general?: EgroknGeneral
  info?: { id?: string | number }
}

type EgroknPayload = EgroknRecord[] | { items?: EgroknRecord[]; data?: EgroknRecord[] }

function collectStrings(value: unknown, depth = 0): string[] {
  if (depth > 3 || value === null || value === undefined) return []
  if (typeof value === 'string') return [value]
  if (typeof value === 'number') return [String(value)]
  if (Array.isArray(value)) return value.flatMap((item) => collectStrings(item, depth + 1))
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).flatMap((item) => collectStrings(item, depth + 1))
  }
  return []
}

function parseCoords(coords: EgroknCoords | undefined): { lat: number; lng: number } | null {
  if (!coords) return null
  const candidates = [
    ...(coords.selfCoord ?? []),
    ...(coords.center ? [coords.center] : []),
  ]
  for (const point of candidates) {
    let x = Number(point.x)
    let y = Number(point.y)
    if ((!Number.isFinite(x) || !Number.isFinite(y)) && typeof point.point === 'string') {
      const match = /([-\d.]+)\s+([-\d.]+)/.exec(point.point)
      if (match) {
        x = Number(match[1])
        y = Number(match[2])
      }
    }
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const lng = Math.abs(x) > 90 ? x : x
      const lat = Math.abs(y) > 90 ? y : y
      const looksLikeXIsLng = Math.abs(lng) > Math.abs(lat)
      if (looksLikeXIsLng && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat: y, lng: x }
    }
  }
  return null
}

function parseRecords(text: string): EgroknRecord[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed) as EgroknPayload
    if (Array.isArray(parsed)) return parsed
    if (Array.isArray(parsed.items)) return parsed.items
    if (Array.isArray(parsed.data)) return parsed.data
    return []
  } catch {
    return trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line) as EgroknRecord
        } catch {
          return null
        }
      })
      .filter((item): item is EgroknRecord => Boolean(item))
  }
}

const DEFAULT_DATA_URL = 'https://opendata.mkrf.ru/opendata/7705851331-egrkn/data-70-structure-17.json.zip'

function matchesCity(record: EgroknRecord, city: string): boolean {
  const general = record.general
  if (!general) return false
  const haystack = [
    general.name ?? '',
    general.region?.value ?? '',
    ...collectStrings(general.address),
  ]
    .join(' ')
    .toLowerCase()
  return haystack.includes(city.toLowerCase())
}

export async function fetchEgroknPlaces(city: string): Promise<Attraction[]> {
  return cached(`egrokn:${city}`, 24 * 60 * 60 * 1000, async () => {
    const sourceUrl = process.env.EGROKN_DATA_URL || DEFAULT_DATA_URL
    const response = await fetchWithTimeout(sourceUrl, {}, 30_000)
    if (!response.ok) {
      throw new Error(`ЕГРОКН -> HTTP ${response.status}`)
    }
    const text = await response.text()
    const records = parseRecords(text)
    const fetchedAt = new Date().toISOString()
    const places: Attraction[] = []
    const seen = new Set<string>()

    for (const record of records) {
      const general = record.general
      const title = general?.name?.trim()
      if (!title) continue
      if (!matchesCity(record, city)) continue
      const point = parseCoords(general?.coords)
      if (!point) continue
      const key = title.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)

      const rawId = general?.id ?? record.info?.id ?? `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`
      const rawType = `${general?.objectType?.value ?? ''} ${general?.heritageType?.value ?? ''}`.toLowerCase()
      const category = rawType.includes('парк') || rawType.includes('сад') || rawType.includes('усадьб') || rawType.includes('ансамбл')
        ? 'Архитектура'
        : rawType.includes('памятник') || rawType.includes('истори')
          ? 'История'
          : 'Архитектура'

      places.push({
        id: `egrokn-${rawId}`,
        city,
        title,
        category,
        openHours: 'нет данных',
        seasonality: 'круглый год',
        ticketPrice: null,
        currency: 'RUB',
        lat: point.lat,
        lng: point.lng,
        durationMin: 60,
        indoor: false,
        accessibility: 'unknown',
        provider: 'egrokn',
        sourceUrl: 'https://opendata.mkrf.ru/opendata/7705851331-egrkn/',
        fetchedAt,
      })
    }

    return places
  })
}
