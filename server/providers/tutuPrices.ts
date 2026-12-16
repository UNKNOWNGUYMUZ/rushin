export type TutuTrainTrip = {
  trainNumber: string
  departureStationCode: string
  arrivalStationCode: string
  departureTime: string
  arrivalTime: string
  travelMinutes: number | null
  minPrice: number
  category: string
}

export type TutuTrainLookup = {
  trips: TutuTrainTrip[]
  url: string | null
  note: string | null
}

type CacheEntry = {
  expiresAt: number
  value: TutuTrainLookup
}

const SUCCESS_TTL_MS = 2 * 60 * 60 * 1000
const FAILURE_TTL_MS = 2 * 60 * 1000
const cache = new Map<string, CacheEntry>()

function parseCategories(value: unknown) {
  if (!Array.isArray(value)) return []
  const categories: Array<{ price: number; type: string }> = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const price = Number(record.price)
    if (!Number.isFinite(price) || price <= 0) continue
    categories.push({
      price: Math.round(price),
      type: typeof record.type === 'string' ? record.type : '',
    })
  }
  return categories
}

function parseTrip(value: unknown): TutuTrainTrip | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const categories = parseCategories(row.categories)
  if (!categories.length) return null
  const cheapest = [...categories].sort((a, b) => a.price - b.price)[0]
  const trainNumber = row.trainNumber !== undefined && row.trainNumber !== null ? String(row.trainNumber) : ''
  if (!trainNumber) return null
  const departureTime = typeof row.departureTime === 'string' ? row.departureTime.slice(0, 5) : ''
  const arrivalTime = typeof row.arrivalTime === 'string' ? row.arrivalTime.slice(0, 5) : ''
  if (!departureTime) return null
  const seconds = Number(row.travelTimeInSeconds)
  return {
    trainNumber,
    departureStationCode: typeof row.departureStation === 'string' ? row.departureStation : '',
    arrivalStationCode: typeof row.arrivalStation === 'string' ? row.arrivalStation : '',
    departureTime,
    arrivalTime,
    travelMinutes: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds / 60) : null,
    minPrice: cheapest.price,
    category: cheapest.type,
  }
}

export function buildTutuScheduleLink(relativeUrl: string | null) {
  const fallback = process.env.TUTU_AFFILIATE_URL || 'https://www.tutu.ru/'
  if (!relativeUrl) return fallback
  try {
    const url = new URL(relativeUrl, 'https://www.tutu.ru/')
    const marker = process.env.TRAVELPAYOUTS_MARKER
    if (marker && !url.searchParams.has('marker')) url.searchParams.set('marker', marker)
    return url.toString()
  } catch {
    return fallback
  }
}

export async function fetchTutuTrainPrices(fromCode: string, toCode: string): Promise<TutuTrainLookup> {
  if (!fromCode || !toCode) return { trips: [], url: null, note: null }
  const cacheKey = `${fromCode}|${toCode}`
  const cached = cache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.value

  const url = new URL('https://suggest.travelpayouts.com/search')
  url.searchParams.set('service', 'tutu_trains')
  url.searchParams.set('term', fromCode)
  url.searchParams.set('term2', toCode)

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const payload = await response.json() as { trips?: unknown; url?: unknown }
    const rawTrips = Array.isArray(payload.trips) ? payload.trips : []
    const seen = new Set<string>()
    const trips = rawTrips
      .map(parseTrip)
      .filter((trip): trip is TutuTrainTrip => trip !== null)
      .sort((a, b) => a.minPrice - b.minPrice)
      .filter((trip) => {
        const key = `${trip.trainNumber}|${trip.departureTime}|${trip.arrivalTime}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 5)
    const value: TutuTrainLookup = {
      trips,
      url: typeof payload.url === 'string' ? payload.url : null,
      note: null,
    }
    cache.set(cacheKey, {
      expiresAt: Date.now() + (trips.length ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
      value,
    })
    return value
  } catch (error) {
    console.warn('tutu prices provider failed', error instanceof Error ? error.message : String(error))
    const value: TutuTrainLookup = {
      trips: [],
      url: null,
      note: 'Туту: цены поездов временно недоступны — показаны только направления',
    }
    cache.set(cacheKey, { expiresAt: Date.now() + FAILURE_TTL_MS, value })
    return value
  }
}
