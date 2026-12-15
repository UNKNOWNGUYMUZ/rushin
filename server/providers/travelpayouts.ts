import { normalizeCityName } from '../tutuData.js'

export type TravelpayoutsFlight = {
  airline: string
  flightNumber: string
  origin: string
  destination: string
  originAirport: string
  destinationAirport: string
  departureAt: string
  price: number
  transfers: number
  durationMinutes: number | null
  link: string
  gate: string | null
}

export type TravelpayoutsLookup = {
  flights: TravelpayoutsFlight[]
  note: string | null
}

const CITY_IATA: Record<string, string> = {
  'москва': 'MOW',
  'санкт-петербург': 'LED',
  'казань': 'KZN',
  'сочи': 'AER',
  'владивосток': 'VVO',
  'калининград': 'KGD',
  'екатеринбург': 'SVX',
  'новосибирск': 'OVB',
  'нижний новгород': 'GOJ',
  'самара': 'KUF',
  'ростов-на-дону': 'ROV',
  'краснодар': 'KRR',
  'уфа': 'UFA',
  'иркутск': 'IKT',
  'мурманск': 'MMK',
  'ярославль': 'IAR',
  'пермь': 'PEE',
  'воронеж': 'VOZ',
  'тюмень': 'TJM',
}

type CacheEntry = {
  expiresAt: number
  value: TravelpayoutsLookup
}

const SUCCESS_TTL_MS = 6 * 60 * 60 * 1000
const FAILURE_TTL_MS = 2 * 60 * 1000
const cache = new Map<string, CacheEntry>()

export function travelpayoutsConfigured() {
  return Boolean(process.env.TRAVELPAYOUTS_API_TOKEN?.trim())
}

function iataForCity(city: string) {
  return CITY_IATA[normalizeCityName(city)] || null
}

function parseDuration(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  return Math.round(value)
}

function parseFlightRow(row: Record<string, unknown>): TravelpayoutsFlight | null {
  const price = Number(row.price)
  if (!Number.isFinite(price) || price <= 0) return null
  const departureAt = typeof row.departure_at === 'string' ? row.departure_at : ''
  if (!departureAt) return null
  const transfers = Number(row.transfers)
  return {
    airline: typeof row.airline === 'string' && row.airline ? row.airline : '—',
    flightNumber: row.flight_number !== undefined && row.flight_number !== null ? String(row.flight_number) : '',
    origin: typeof row.origin === 'string' ? row.origin : '',
    destination: typeof row.destination === 'string' ? row.destination : '',
    originAirport: typeof row.origin_airport === 'string' ? row.origin_airport : '',
    destinationAirport: typeof row.destination_airport === 'string' ? row.destination_airport : '',
    departureAt,
    price: Math.round(price),
    transfers: Number.isFinite(transfers) && transfers > 0 ? Math.round(transfers) : 0,
    durationMinutes: parseDuration(row.duration_to ?? row.duration),
    link: typeof row.link === 'string' ? row.link : '',
    gate: typeof row.gate === 'string' && row.gate ? row.gate : null,
  }
}

export function buildAviasalesLink(link: string) {
  let target = link || 'https://www.aviasales.ru/'
  if (target.startsWith('/search')) {
    target = `https://www.aviasales.ru${target}`
  } else if (target.startsWith('/')) {
    target = `https://www.aviasales.ru/search${target}`
  }
  try {
    const url = new URL(target)
    const marker = process.env.TRAVELPAYOUTS_MARKER
    if (marker && !url.searchParams.has('marker')) url.searchParams.set('marker', marker)
    return url.toString()
  } catch {
    return 'https://www.aviasales.ru/'
  }
}

export async function fetchTravelpayoutsFlights(
  originCity: string,
  city: string,
  departDate: string,
): Promise<TravelpayoutsLookup> {
  const token = process.env.TRAVELPAYOUTS_API_TOKEN?.trim()
  if (!token) return { flights: [], note: null }
  const originCode = iataForCity(originCity)
  const destinationCode = iataForCity(city)
  if (!originCode || !destinationCode || originCode === destinationCode || !departDate) {
    return { flights: [], note: null }
  }

  const cacheKey = `${originCode}|${destinationCode}|${departDate}`
  const cached = cache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.value

  const url = new URL('https://api.travelpayouts.com/aviasales/v3/prices_for_dates')
  url.searchParams.set('origin', originCode)
  url.searchParams.set('destination', destinationCode)
  url.searchParams.set('departure_at', departDate)
  url.searchParams.set('one_way', 'true')
  url.searchParams.set('direct', 'false')
  url.searchParams.set('currency', 'rub')
  url.searchParams.set('limit', '10')
  url.searchParams.set('page', '1')
  url.searchParams.set('sorting', 'price')
  url.searchParams.set('market', 'ru')

  try {
    const response = await fetch(url, {
      headers: {
        'X-Access-Token': token,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const payload = await response.json() as { success?: boolean; data?: unknown; error?: unknown }
    if (!payload.success || !Array.isArray(payload.data)) {
      const value: TravelpayoutsLookup = {
        flights: [],
        note: 'Travelpayouts: цены авиабилетов на выбранную дату не найдены',
      }
      cache.set(cacheKey, { expiresAt: Date.now() + FAILURE_TTL_MS, value })
      return value
    }
    const seen = new Set<string>()
    const flights = payload.data
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map(parseFlightRow)
      .filter((flight): flight is TravelpayoutsFlight => flight !== null)
      .filter((flight) => flight.departureAt.slice(0, 10) === departDate)
      .sort((a, b) => a.price - b.price)
      .filter((flight) => {
        const key = `${flight.airline}|${flight.flightNumber}|${flight.departureAt}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 3)

    const value: TravelpayoutsLookup = {
      flights,
      note: flights.length ? null : 'Travelpayouts: на выбранную дату кэшированных авиабилетов нет',
    }
    cache.set(cacheKey, {
      expiresAt: Date.now() + (flights.length ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
      value,
    })
    return value
  } catch (error) {
    console.warn('travelpayouts provider failed', error instanceof Error ? error.message : String(error))
    const value: TravelpayoutsLookup = {
      flights: [],
      note: 'Travelpayouts временно недоступен — цены авиабилетов не получены',
    }
    cache.set(cacheKey, { expiresAt: Date.now() + FAILURE_TTL_MS, value })
    return value
  }
}
