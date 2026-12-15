import type { Attraction } from '../dataLayer.js'
import { cached, fetchJson } from './common.js'

type GoskatalogMuseum = {
  id?: number
  name?: string
  addressString?: string | null
  latitude?: number | null
  longitude?: number | null
  types?: Array<{ name?: string }>
}

type GoskatalogResponse = {
  museums?: GoskatalogMuseum[]
}

function normalizeEntity(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()
}

function matchesCity(address: string | null | undefined, city: string): boolean {
  if (!address || !city) return false
  const hay = normalizeEntity(address)
  const needle = normalizeEntity(city)
  return hay.includes(`${needle} г`) || hay.includes(`${needle},`) || hay.includes(`${needle} `)
}

function shortMuseumName(name: string): string {
  const trimmed = name.replace(/\s+/g, ' ').trim()
  const short = trimmed.split(/\s+-\s+(?:филиал|отдел|структурное подразделение)/i)[0]
  return short.trim() || trimmed
}

export async function fetchGoskatalogMuseums(
  city: string,
  center?: { lat: number; lng: number },
): Promise<Attraction[]> {
  return cached(`goskatalog:${city}`, 24 * 60 * 60 * 1000, async () => {
    const data = await fetchJson<GoskatalogResponse>(
      'https://goskatalog.ru/muzfo-rest/rest/museums?limit=5000',
      {},
      25_000,
    )
    const fetchedAt = new Date().toISOString()
    const places: Attraction[] = []
    const seen = new Set<string>()

    for (const museum of data.museums ?? []) {
      const title = museum.name?.trim()
      if (!museum.id || !title) continue
      if (!matchesCity(museum.addressString, city)) continue
      const key = title.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)

      const lat = Number(museum.latitude)
      const lng = Number(museum.longitude)
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0
      const placeLat = hasCoords ? lat : center?.lat
      const placeLng = hasCoords ? lng : center?.lng
      if (!Number.isFinite(placeLat) || !Number.isFinite(placeLng)) continue

      places.push({
        id: `gsk-${museum.id}`,
        city,
        title: shortMuseumName(title),
        category: 'Музеи',
        openHours: 'нет данных',
        seasonality: 'круглый год',
        ticketPrice: null,
        currency: 'RUB',
        lat: placeLat as number,
        lng: placeLng as number,
        durationMin: 90,
        indoor: true,
        accessibility: 'unknown',
        provider: 'goskatalog',
        sourceUrl: `https://goskatalog.ru/portal/#!/museums?id=${museum.id}`,
        fetchedAt,
      })
    }

    return places
  })
}
