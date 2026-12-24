import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

export type TutuHotel = {
  id: string
  category: string
  name: string
  url: string
  image: string | null
  price: number | null
  stars: number | null
  score: number | null
  maxScore: number | null
  address: string
  facilities: string[]
  roomTypes: string[]
  description: string
  country: string
}

export type TutuRailDirection = {
  fromStation: string
  toStation: string
  fromCode: string
  toCode: string
  hasTransfers: boolean
}

export type TutuBusDirection = {
  fromStation: string
  toStation: string
  fromId: string
  toId: string
}

type RailTuple = [string, string, number]
type RailMap = Record<string, Record<string, RailTuple[]>>
type BusTuple = [string, string]
type BusMap = Record<string, Record<string, BusTuple>>
type StationTuple = [string, string]

const moduleDirectory = dirname(fileURLToPath(import.meta.url))
const datasetsDirectory = [
  resolve(moduleDirectory, 'datasets'),
  resolve(process.cwd(), 'server', 'datasets'),
].find((candidate) => existsSync(candidate)) || resolve(moduleDirectory, 'datasets')

function loadGzipDataset<T>(fileName: string): T | null {
  try {
    const raw = readFileSync(resolve(datasetsDirectory, fileName))
    return JSON.parse(gunzipSync(raw).toString('utf8')) as T
  } catch {
    return null
  }
}

let hotelsCache: Record<string, TutuHotel[]> | null | undefined
let railCache: {
  map: RailMap
  fromNames: string[]
  toNames: string[]
  stationNames: Map<string, string>
} | null | undefined
let busCache: BusMap | null | undefined
let stationsCache: Record<string, StationTuple> | null | undefined

function getHotels(): Record<string, TutuHotel[]> | null {
  if (hotelsCache === undefined) {
    hotelsCache = loadGzipDataset<Record<string, TutuHotel[]>>('tutu-hotels.json.gz')
  }
  return hotelsCache
}

function getRail(): {
  map: RailMap
  fromNames: string[]
  toNames: string[]
  stationNames: Map<string, string>
} | null {
  if (railCache === undefined) {
    const map = loadGzipDataset<RailMap>('tutu-rail-directions.json.gz')
    if (!map) {
      railCache = null
    } else {
      const toNames = new Set<string>()
      const stationNames = new Map<string, string>()
      for (const [fromName, row] of Object.entries(map)) {
        for (const [toName, list] of Object.entries(row)) {
          toNames.add(toName)
          for (const [fromCode, toCode] of list) {
            if (fromCode && !stationNames.has(fromCode)) {
              stationNames.set(fromCode, cleanStationName(fromName))
            }
            if (toCode && !stationNames.has(toCode)) {
              stationNames.set(toCode, cleanStationName(toName))
            }
          }
        }
      }
      railCache = { map, fromNames: Object.keys(map), toNames: [...toNames], stationNames }
    }
  }
  return railCache
}

function getBus(): BusMap | null {
  if (busCache === undefined) {
    busCache = loadGzipDataset<BusMap>('tutu-bus-directions.json.gz')
  }
  return busCache
}

export function normalizeCityName(value: string) {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()
}

export function cleanStationName(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

export function matchCityName(candidate: string, city: string) {
  const normalizedCandidate = normalizeCityName(candidate)
  const normalizedCity = normalizeCityName(city)
  if (!normalizedCandidate || !normalizedCity) return false
  if (normalizedCandidate === normalizedCity) return true
  return normalizedCandidate.startsWith(`${normalizedCity} `)
    || normalizedCandidate.startsWith(`${normalizedCity}-`)
    || normalizedCandidate.startsWith(`${normalizedCity}(`)
}

function cityCandidates(names: string[], city: string) {
  const normalizedCity = normalizeCityName(city)
  return names
    .filter((name) => matchCityName(name, city))
    .sort((a, b) => {
      const exactDelta = Number(normalizeCityName(a) !== normalizedCity) - Number(normalizeCityName(b) !== normalizedCity)
      if (exactDelta !== 0) return exactDelta
      return a.length - b.length || a.localeCompare(b, 'ru')
    })
}

export function getTutuHotels(city: string): TutuHotel[] {
  const hotels = getHotels()
  if (!hotels) return []
  if (hotels[city]) return hotels[city]
  const normalizedCity = normalizeCityName(city)
  const key = Object.keys(hotels).find((name) => normalizeCityName(name) === normalizedCity)
  return key ? hotels[key] : []
}

export function getTutuRailDirections(origin: string, city: string): TutuRailDirection[] {
  const rail = getRail()
  if (!rail) return []
  const fromCandidates = cityCandidates(rail.fromNames, origin)
  const toCandidates = cityCandidates(rail.toNames, city)
  const seen = new Set<string>()
  const directions: TutuRailDirection[] = []
  for (const fromStation of fromCandidates) {
    const row = rail.map[fromStation]
    if (!row) continue
    for (const toStation of toCandidates) {
      const list = row[toStation]
      if (!list) continue
      for (const [fromCode, toCode, transfers] of list) {
        const key = `${normalizeCityName(fromStation)}|${normalizeCityName(toStation)}|${transfers}`
        if (seen.has(key)) continue
        seen.add(key)
        directions.push({
          fromStation: cleanStationName(fromStation),
          toStation: cleanStationName(toStation),
          fromCode,
          toCode,
          hasTransfers: transfers === 1,
        })
      }
    }
  }
  return directions
}

export type TutuTransferRoute = {
  hub: string
  first: TutuRailDirection
  second: TutuRailDirection
}

const PREFERRED_TRANSFER_HUBS = [
  'Хабаровск',
  'Новосибирск',
  'Иркутск',
  'Красноярск',
  'Екатеринбург',
  'Омск',
  'Чита',
  'Улан-Удэ',
]

export function findTutuTransferRoute(origin: string, city: string): TutuTransferRoute | null {
  const rail = getRail()
  if (!rail) return null
  const normalizedOrigin = normalizeCityName(origin)
  const normalizedCity = normalizeCityName(city)
  if (!normalizedOrigin || !normalizedCity || normalizedOrigin === normalizedCity) return null

  const candidates = [...PREFERRED_TRANSFER_HUBS]
  for (const fromName of cityCandidates(rail.fromNames, origin)) {
    const row = rail.map[fromName]
    if (!row) continue
    for (const toName of Object.keys(row)) {
      const normalizedName = normalizeCityName(toName)
      if (normalizedName === normalizedOrigin || normalizedName === normalizedCity) continue
      if (!candidates.some((candidate) => normalizeCityName(candidate) === normalizedName)) {
        candidates.push(toName)
      }
    }
  }

  for (const hubName of candidates) {
    const normalizedHub = normalizeCityName(hubName)
    if (normalizedHub === normalizedOrigin || normalizedHub === normalizedCity) continue
    const first = getTutuRailDirections(origin, hubName).find((direction) => !direction.hasTransfers)
    const second = getTutuRailDirections(hubName, city).find((direction) => !direction.hasTransfers)
    if (first && second) {
      return {
        hub: cleanStationName(first.toStation || hubName),
        first,
        second,
      }
    }
  }
  return null
}

export function getTutuBusDirection(origin: string, city: string): TutuBusDirection | null {
  const bus = getBus()
  if (!bus) return null
  const fromName = cityCandidates(Object.keys(bus), origin)[0]
  if (!fromName) return null
  const row = bus[fromName]
  const toName = cityCandidates(Object.keys(row), city)[0]
  if (!toName) return null
  const [fromId, toId] = row[toName]
  return {
    fromStation: cleanStationName(fromName),
    toStation: cleanStationName(toName),
    fromId,
    toId,
  }
}

export function getTutuStationNameByCode(code: string): string | null {
  const rail = getRail()
  if (!rail) return null
  return rail.stationNames.get(code) || null
}

export function getTutuStation(stationId: string): { name: string; nameRus: string } | null {
  if (stationsCache === undefined) {
    stationsCache = loadGzipDataset<Record<string, StationTuple>>('tutu-stations.json.gz')
  }
  if (!stationsCache) return null
  const entry = stationsCache[stationId]
  if (!entry) return null
  return { name: entry[0] || '', nameRus: entry[1] || entry[0] || '' }
}
