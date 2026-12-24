import crypto from 'node:crypto'
import { shortenPlaceTitle } from './placeTitle.js'
import { enrichContext, enrichPlaces } from './providers/index.js'
import { buildAviasalesLink, fetchTravelpayoutsFlights } from './providers/travelpayouts.js'
import {
  buildTutuScheduleLink,
  fetchTutuTrainPrices,
  type TutuTrainLookup,
  type TutuTrainTrip,
} from './providers/tutuPrices.js'
import {
  findTutuTransferRoute,
  getTutuBusDirection,
  getTutuHotels,
  getTutuRailDirections,
  getTutuStationNameByCode,
  normalizeCityName,
  type TutuRailDirection,
  type TutuTransferRoute,
} from './tutuData.js'

export type TripPreferencesInput = {
  city?: unknown
  origin?: unknown
  startDate?: unknown
  endDate?: unknown
  adults?: unknown
  children?: unknown
  groupType?: unknown
  interests?: unknown
  pace?: unknown
  transportModes?: unknown
  walkingDistance?: unknown
  dailyBudget?: unknown
  wishes?: unknown
  accessibility?: unknown
}

export type Attraction = {
  id: string
  city: string
  title: string
  shortTitle?: string
  category: string
  openHours: string
  seasonality: string
  ticketPrice: number | null
  currency: 'RUB'
  lat: number
  lng: number
  durationMin: number
  indoor: boolean
  accessibility: 'full' | 'partial' | 'none' | 'unknown'
  provider?: 'static' | 'wikidata' | 'osm' | 'goskatalog' | 'egrokn'
  sourceUrl?: string
  image?: string | null
  imageAuthor?: string | null
  imageLicense?: string | null
  imageCreditUrl?: string | null
  fetchedAt?: string
}

export type UgcSignal = {
  attractionId: string
  rating: number
  reviews: number
  sentiment: number
}

export type WeatherDay = {
  date: string
  condition: 'sunny' | 'cloudy' | 'rain' | 'snow' | 'frost' | 'heat'
  tempMin: number
  tempMax: number
  precipitationChance: number
}

export type CityEvent = {
  id: string
  city: string
  title: string
  category: string
  startDate: string
  endDate: string
  provider?: 'static' | 'culture' | 'proculture'
  sourceUrl?: string
  fetchedAt?: string
}

export type TransportLeg = {
  trainNumber?: string
  category?: string
  fromStation: string
  toStation: string
  departTime: string
  arriveTime: string
  departDayOffset: number
  arriveDayOffset: number
  durationMinutes: number | null
  pricePerPerson: number | null
  priceSource: 'partner-api' | 'yandex-rasp' | 'travelpayouts' | 'tutu-prices' | 'unavailable'
}

export type TransportOffer = {
  id: string
  mode: 'plane' | 'train' | 'bus' | 'car' | 'suburban'
  title: string
  fromStation: string
  toStation: string
  departTime: string
  arriveTime: string
  transferMinutes: number | null
  transferHub: string | null
  hasTransfers?: boolean
  durationMinutes?: number | null
  pricePerPerson: number | null
  priceSource: 'partner-api' | 'yandex-rasp' | 'travelpayouts' | 'tutu-prices' | 'unavailable'
  source?: 'tutu-directions' | 'tutu-prices' | 'travelpayouts' | 'fallback'
  link: string
  legs?: TransportLeg[]
}

export type StayOffer = {
  id: string
  title: string
  type: 'hotel' | 'apartment' | 'hostel' | 'private' | 'other'
  stars: number | null
  area: 'center' | 'suburb' | 'outside' | 'unknown'
  distanceToCenterKm: number | null
  address?: string
  pricePerNight: number | null
  priceSource: 'partner-api' | 'tutu-hotels' | 'unavailable'
  link: string
  dietaryMatches: string[]
  score?: number | null
  image?: string | null
}

export type DataContext = {
  city: string
  origin: string
  startDate: string
  endDate: string
  days: number
  attractions: Attraction[]
  ugc: UGC[]
  weather: WeatherDay[]
  events: CityEvent[]
  tickets: TransportOffer[]
  stays: StayOffer[]
  unavailable: string[]
  sources?: Record<string, string>
}

type UGC = UgcSignal

const CITY_CATALOG: Record<string, Attraction[]> = {
  'Санкт-Петербург': [
    { id: 'spb-hermitage', city: 'Санкт-Петербург', title: 'Эрмитаж', category: 'Музеи', openHours: '11:00–18:00, пн — выходной', seasonality: 'круглый год', ticketPrice: 500, currency: 'RUB', lat: 59.9398, lng: 30.3146, durationMin: 180, indoor: true, accessibility: 'partial' },
    { id: 'spb-peterhof', city: 'Санкт-Петербург', title: 'Петергоф', category: 'Архитектура', openHours: '10:30–18:00', seasonality: 'май–октябрь (фонтаны)', ticketPrice: 1000, currency: 'RUB', lat: 59.8848, lng: 29.9086, durationMin: 240, indoor: false, accessibility: 'partial' },
    { id: 'spb-russian-museum', city: 'Санкт-Петербург', title: 'Русский музей', category: 'Музеи', openHours: '10:00–18:00', seasonality: 'круглый год', ticketPrice: 450, currency: 'RUB', lat: 59.9386, lng: 30.3324, durationMin: 150, indoor: true, accessibility: 'full' },
    { id: 'spb-isaac', city: 'Санкт-Петербург', title: 'Исаакиевский собор', category: 'Архитектура', openHours: '10:00–18:00', seasonality: 'круглый год', ticketPrice: 400, currency: 'RUB', lat: 59.9342, lng: 30.3061, durationMin: 60, indoor: true, accessibility: 'none' },
    { id: 'spb-summer-garden', city: 'Санкт-Петербург', title: 'Летний сад', category: 'Парки', openHours: '10:00–21:00', seasonality: 'май–сентябрь', ticketPrice: 0, currency: 'RUB', lat: 59.9451, lng: 30.3342, durationMin: 90, indoor: false, accessibility: 'full' },
    { id: 'spb-mariinsky', city: 'Санкт-Петербург', title: 'Мариинский театр', category: 'Культура', openHours: 'по спектаклям', seasonality: 'круглый год', ticketPrice: 2000, currency: 'RUB', lat: 59.9256, lng: 30.296, durationMin: 180, indoor: true, accessibility: 'full' },
    { id: 'spb-faberge', city: 'Санкт-Петербург', title: 'Музей Фаберже', category: 'История', openHours: '10:00–20:45', seasonality: 'круглый год', ticketPrice: 600, currency: 'RUB', lat: 59.9449, lng: 30.3406, durationMin: 90, indoor: true, accessibility: 'full' },
    { id: 'spb-nevsky', city: 'Санкт-Петербург', title: 'Невский проспект', category: 'Архитектура', openHours: 'круглосуточно', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 59.9311, lng: 30.3353, durationMin: 120, indoor: false, accessibility: 'partial' },
  ],
  'Москва': [
    { id: 'msk-tretyakov', city: 'Москва', title: 'Третьяковская галерея', category: 'Музеи', openHours: '10:00–18:00, пн — выходной', seasonality: 'круглый год', ticketPrice: 600, currency: 'RUB', lat: 55.7415, lng: 37.6208, durationMin: 150, indoor: true, accessibility: 'full' },
    { id: 'msk-kremlin', city: 'Москва', title: 'Московский Кремль', category: 'История', openHours: '10:00–17:00, чт — выходной', seasonality: 'круглый год', ticketPrice: 700, currency: 'RUB', lat: 55.752, lng: 37.6175, durationMin: 180, indoor: false, accessibility: 'partial' },
    { id: 'msk-gorky', city: 'Москва', title: 'Парк Горького', category: 'Парки', openHours: 'круглосуточно', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 55.7313, lng: 37.6019, durationMin: 120, indoor: false, accessibility: 'full' },
    { id: 'msk-zaryadye', city: 'Москва', title: 'Зарядье', category: 'Природа', openHours: '10:00–21:00', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 55.7512, lng: 37.6293, durationMin: 90, indoor: false, accessibility: 'full' },
    { id: 'msk-vdnh', city: 'Москва', title: 'ВДНХ', category: 'Архитектура', openHours: '09:00–22:00', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 55.8264, lng: 37.6377, durationMin: 180, indoor: false, accessibility: 'full' },
    { id: 'msk-bolshoi', city: 'Москва', title: 'Большой театр', category: 'Культура', openHours: 'по спектаклям', seasonality: 'круглый год', ticketPrice: 3000, currency: 'RUB', lat: 55.7601, lng: 37.6186, durationMin: 180, indoor: true, accessibility: 'full' },
  ],
  'Казань': [
    { id: 'kzn-kremlin', city: 'Казань', title: 'Казанский кремль', category: 'История', openHours: '08:00–22:00', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 55.7989, lng: 49.1055, durationMin: 150, indoor: false, accessibility: 'partial' },
    { id: 'kzn-kul-sharif', city: 'Казань', title: 'Мечеть Кул-Шариф', category: 'Архитектура', openHours: '09:00–19:00', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 55.7983, lng: 49.1053, durationMin: 60, indoor: true, accessibility: 'partial' },
    { id: 'kzn-bauman', city: 'Казань', title: 'Улица Баумана', category: 'Архитектура', openHours: 'круглосуточно', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 55.7877, lng: 49.1222, durationMin: 90, indoor: false, accessibility: 'full' },
    { id: 'kzn-riviera', city: 'Казань', title: 'Аквапарк «Ривьера»', category: 'Развлечения', openHours: '10:00–22:00', seasonality: 'круглый год', ticketPrice: 1800, currency: 'RUB', lat: 55.7774, lng: 49.1222, durationMin: 240, indoor: true, accessibility: 'full' },
  ],
  'Сочи': [
    { id: 'sch-rosa', city: 'Сочи', title: 'Роза Хутор', category: 'Природа', openHours: '09:00–18:00', seasonality: 'круглый год (лыжи — зима)', ticketPrice: 2000, currency: 'RUB', lat: 43.5692, lng: 40.32, durationMin: 300, indoor: false, accessibility: 'partial' },
    { id: 'sch-arboretum', city: 'Сочи', title: 'Сочинский дендрарий', category: 'Парки', openHours: '08:00–20:00', seasonality: 'круглый год', ticketPrice: 350, currency: 'RUB', lat: 43.5803, lng: 39.7401, durationMin: 150, indoor: false, accessibility: 'partial' },
    { id: 'sch-olympiapark', city: 'Сочи', title: 'Олимпийский парк', category: 'Архитектура', openHours: 'круглосуточно', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 43.4062, lng: 39.9577, durationMin: 180, indoor: false, accessibility: 'full' },
    { id: 'sch-seaside', city: 'Сочи', title: 'Приморская набережная', category: 'Природа', openHours: 'круглосуточно', seasonality: 'круглый год', ticketPrice: 0, currency: 'RUB', lat: 43.5852, lng: 39.7231, durationMin: 90, indoor: false, accessibility: 'full' },
  ],
}

const UGC_BY_CITY: Record<string, UGC[]> = {
  'Санкт-Петербург': [
    { attractionId: 'spb-hermitage', rating: 4.8, reviews: 126400, sentiment: 0.82 },
    { attractionId: 'spb-peterhof', rating: 4.7, reviews: 78400, sentiment: 0.79 },
    { attractionId: 'spb-russian-museum', rating: 4.6, reviews: 41200, sentiment: 0.71 },
    { attractionId: 'spb-isaac', rating: 4.5, reviews: 63100, sentiment: 0.66 },
    { attractionId: 'spb-summer-garden', rating: 4.6, reviews: 18200, sentiment: 0.7 },
    { attractionId: 'spb-mariinsky', rating: 4.8, reviews: 22100, sentiment: 0.84 },
    { attractionId: 'spb-faberge', rating: 4.7, reviews: 15800, sentiment: 0.8 },
    { attractionId: 'spb-nevsky', rating: 4.4, reviews: 88900, sentiment: 0.6 },
  ],
  'Москва': [
    { attractionId: 'msk-tretyakov', rating: 4.7, reviews: 54300, sentiment: 0.78 },
    { attractionId: 'msk-kremlin', rating: 4.6, reviews: 97100, sentiment: 0.72 },
    { attractionId: 'msk-gorky', rating: 4.5, reviews: 34800, sentiment: 0.69 },
    { attractionId: 'msk-zaryadye', rating: 4.6, reviews: 29600, sentiment: 0.71 },
    { attractionId: 'msk-vdnh', rating: 4.4, reviews: 45300, sentiment: 0.63 },
    { attractionId: 'msk-bolshoi', rating: 4.8, reviews: 18900, sentiment: 0.85 },
  ],
  'Казань': [
    { attractionId: 'kzn-kremlin', rating: 4.7, reviews: 38200, sentiment: 0.76 },
    { attractionId: 'kzn-kul-sharif', rating: 4.8, reviews: 21400, sentiment: 0.81 },
    { attractionId: 'kzn-bauman', rating: 4.4, reviews: 17600, sentiment: 0.58 },
    { attractionId: 'kzn-riviera', rating: 4.3, reviews: 9800, sentiment: 0.55 },
  ],
  'Сочи': [
    { attractionId: 'sch-rosa', rating: 4.6, reviews: 41200, sentiment: 0.74 },
    { attractionId: 'sch-arboretum', rating: 4.5, reviews: 24700, sentiment: 0.66 },
    { attractionId: 'sch-olympiapark', rating: 4.4, reviews: 19300, sentiment: 0.6 },
    { attractionId: 'sch-seaside', rating: 4.3, reviews: 30100, sentiment: 0.57 },
  ],
}

const EVENT_CATALOG: CityEvent[] = [
  { id: 'ev-spb-white-nights', city: 'Санкт-Петербург', title: 'Белые ночи', category: 'Культура', startDate: '2027-06-01', endDate: '2027-07-15' },
  { id: 'ev-spb-gastro', city: 'Санкт-Петербург', title: 'Гастрономический фестиваль «Петербургский завтрак»', category: 'Гастрономия', startDate: '2027-06-10', endDate: '2027-06-14' },
  { id: 'ev-msk-vdnh-fest', city: 'Москва', title: 'Фестиваль на ВДНХ', category: 'Развлечения', startDate: '2027-06-05', endDate: '2027-06-20' },
  { id: 'ev-kzn-sabantuy', city: 'Казань', title: 'Сабантуй', category: 'Культура', startDate: '2027-06-20', endDate: '2027-06-22' },
]

export function getCityEvents(city: string): CityEvent[] {
  return EVENT_CATALOG.filter((event) => event.city === city)
}

function travelingDates(preferences: TripPreferencesInput) {
  const startDate = String(preferences.startDate || '')
  const endDate = String(preferences.endDate || startDate)
  const start = new Date(`${startDate}T00:00:00`)
  const end = new Date(`${endDate}T00:00:00`)
  const days = Number.isFinite(start.getTime()) && Number.isFinite(end.getTime())
    ? Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
    : 1
  return { startDate, endDate, days, start }
}

function seasonMonth(start: Date): number {
  return Number.isFinite(start.getTime()) ? start.getMonth() + 1 : 1
}

function buildWeather(startDate: string, days: number, month: number): WeatherDay[] {
  const base = new Date(`${startDate}T00:00:00`)
  const winter = month === 12 || month <= 2
  const summer = month >= 6 && month <= 8
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(base)
    date.setDate(date.getDate() + index)
    const iso = date.toISOString().slice(0, 10)
    const seed = (date.getDate() * 7 + month * 3) % 10
    const condition: WeatherDay['condition'] = winter ? (seed > 7 ? 'snow' : 'frost') : summer ? (seed > 8 ? 'rain' : seed > 6 ? 'cloudy' : 'sunny') : (seed > 7 ? 'rain' : 'cloudy')
    return {
      date: iso,
      condition,
      tempMin: winter ? -12 : summer ? 16 : 6,
      tempMax: winter ? -3 : summer ? 25 : 14,
      precipitationChance: condition === 'rain' ? 70 : condition === 'snow' ? 65 : condition === 'cloudy' ? 30 : 10,
    }
  })
}

function isAttractionInSeason(attraction: Attraction, month: number) {
  if (attraction.seasonality === 'круглый год') return true
  if (attraction.seasonality.includes('май–октябрь')) return month >= 5 && month <= 10
  if (attraction.seasonality.includes('май–сентябрь')) return month >= 5 && month <= 9
  return true
}

function tutuLink() {
  return process.env.TUTU_AFFILIATE_URL || 'https://www.tutu.ru/'
}

const TRAIN_CATEGORY_LABELS: Record<string, string> = {
  plazcard: 'плацкарт',
  coupe: 'купе',
  lux: 'люкс',
  soft: 'мягкий вагон',
  sedentary: 'сидячий',
  seat: 'сидячий',
  common: 'общий',
  econom: 'эконом',
}

function trainCategoryLabel(category: string) {
  const value = category.toLowerCase()
  return TRAIN_CATEGORY_LABELS[value] || category || 'билет'
}

function parseClockMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function arrivalDayOffset(departTime: string, durationMinutes: number | null | undefined): number {
  const depart = parseClockMinutes(departTime)
  if (depart === null || !durationMinutes || durationMinutes <= 0) return 0
  return Math.floor((depart + durationMinutes) / 1440)
}

function singleLeg(
  fromStation: string,
  toStation: string,
  departTime: string,
  arriveTime: string,
  durationMinutes: number | null,
  pricePerPerson: number | null,
  priceSource: TransportOffer['priceSource'],
  extra?: { trainNumber?: string; category?: string },
): TransportLeg {
  return {
    ...extra,
    fromStation,
    toStation,
    departTime,
    arriveTime,
    departDayOffset: 0,
    arriveDayOffset: arrivalDayOffset(departTime, durationMinutes),
    durationMinutes,
    pricePerPerson,
    priceSource,
  }
}

type PricedTransferResult = {
  ticket: TransportOffer
  waitMinutes: number
  totalPricePerPerson: number
}

function buildPricedTransferTicket(
  origin: string,
  city: string,
  composition: TutuTransferRoute,
  lookups: [TutuTrainLookup, TutuTrainLookup],
  fallbackLink: string,
): PricedTransferResult | null {
  const firstTrips = lookups[0].trips
  const secondTrips = lookups[1].trips
  if (!firstTrips.length || !secondTrips.length) return null

  type Pair = {
    first: TutuTrainTrip
    second: TutuTrainTrip
    firstDepart: number
    firstArrive: number
    secondDepart: number
    secondArrive: number
    total: number
    totalDuration: number
  }
  const pairs: Pair[] = []
  for (const first of firstTrips) {
    for (const second of secondTrips) {
      const firstDepart = parseClockMinutes(first.departureTime)
      const secondDepartClock = parseClockMinutes(second.departureTime)
      if (firstDepart === null || secondDepartClock === null || !first.travelMinutes || !second.travelMinutes) continue
      const firstArrive = firstDepart + first.travelMinutes
      let secondDepart = Math.floor(firstArrive / 1440) * 1440 + secondDepartClock
      const minTransfer = 60
      while (secondDepart < firstArrive + minTransfer) secondDepart += 1440
      const secondArrive = secondDepart + second.travelMinutes
      pairs.push({
        first,
        second,
        firstDepart,
        firstArrive,
        secondDepart,
        secondArrive,
        total: first.minPrice + second.minPrice,
        totalDuration: secondArrive - firstDepart,
      })
    }
  }
  if (!pairs.length) return null
  pairs.sort((a, b) => a.total - b.total || a.totalDuration - b.totalDuration)
  const best = pairs[0]

  const leg1From = getTutuStationNameByCode(best.first.departureStationCode) || composition.first.fromStation
  const hubStation = getTutuStationNameByCode(best.first.arrivalStationCode)
    || getTutuStationNameByCode(best.second.departureStationCode)
    || composition.hub
  const leg2To = getTutuStationNameByCode(best.second.arrivalStationCode) || composition.second.toStation
  const legs: TransportLeg[] = [
    {
      trainNumber: best.first.trainNumber,
      category: trainCategoryLabel(best.first.category),
      fromStation: leg1From,
      toStation: hubStation,
      departTime: best.first.departureTime,
      arriveTime: best.first.arrivalTime || '—',
      departDayOffset: 0,
      arriveDayOffset: Math.floor(best.firstArrive / 1440),
      durationMinutes: best.first.travelMinutes,
      pricePerPerson: best.first.minPrice,
      priceSource: 'tutu-prices',
    },
    {
      trainNumber: best.second.trainNumber,
      category: trainCategoryLabel(best.second.category),
      fromStation: hubStation,
      toStation: leg2To,
      departTime: best.second.departureTime,
      arriveTime: best.second.arrivalTime || '—',
      departDayOffset: Math.floor(best.secondDepart / 1440),
      arriveDayOffset: Math.floor(best.secondArrive / 1440),
      durationMinutes: best.second.travelMinutes,
      pricePerPerson: best.second.minPrice,
      priceSource: 'tutu-prices',
    },
  ]

  return {
    waitMinutes: best.secondDepart - best.firstArrive,
    totalPricePerPerson: best.total,
    ticket: {
      id: `tutu-transfer-${composition.first.fromCode}-${composition.second.toCode}-${best.first.trainNumber}-${best.second.trainNumber}`.replace(/\s+/g, '-'),
      mode: 'train',
      title: `Поезд с пересадкой · ${origin} → ${city}`,
      fromStation: legs[0].fromStation,
      toStation: legs[1].toStation,
      departTime: best.first.departureTime,
      arriveTime: best.second.arrivalTime || '—',
      transferMinutes: best.secondDepart - best.firstArrive,
      transferHub: hubStation,
      hasTransfers: true,
      durationMinutes: best.totalDuration,
      pricePerPerson: best.total,
      priceSource: 'tutu-prices',
      source: 'tutu-prices',
      link: buildTutuScheduleLink(lookups[0].url) || buildTutuScheduleLink(lookups[1].url) || fallbackLink,
      legs,
    },
  }
}

async function buildTickets(
  city: string,
  origin: string,
  startDate: string,
): Promise<{ tickets: TransportOffer[]; notes: string[] }> {
  const link = tutuLink()
  const notes: string[] = []
  const tickets: TransportOffer[] = []
  const sameCity = normalizeCityName(origin) === normalizeCityName(city)
  if (sameCity) {
    return {
      tickets: [{
        id: 'local-no-ticket',
        mode: 'suburban',
        title: `Билет между городами не требуется · ${city}`,
        fromStation: city,
        toStation: city,
        departTime: '—',
        arriveTime: '—',
        transferMinutes: null,
        transferHub: null,
        hasTransfers: false,
        pricePerPerson: 0,
        priceSource: 'unavailable',
        source: 'fallback',
        link,
        legs: [singleLeg(city, city, '—', '—', null, 0, 'unavailable')],
      }],
      notes,
    }
  }

  const rail = getTutuRailDirections(origin, city)
  const direct = rail.filter((direction) => !direction.hasTransfers)
  const transfer = rail.find((direction) => direction.hasTransfers)
  const bus = getTutuBusDirection(origin, city)
  const transferComposition = transfer ? findTutuTransferRoute(origin, city) : null
  const transferLookupsPromise: Promise<[TutuTrainLookup, TutuTrainLookup] | null> = transferComposition
    ? Promise.all([
        fetchTutuTrainPrices(transferComposition.first.fromCode, transferComposition.first.toCode),
        fetchTutuTrainPrices(transferComposition.second.fromCode, transferComposition.second.toCode),
      ])
    : Promise.resolve(null)

  const [flightLookup, trainResults, transferLookups] = await Promise.all([
    fetchTravelpayoutsFlights(origin, city, startDate),
    Promise.all(
      direct.slice(0, 2).map(async (route) => ({
        route,
        lookup: await fetchTutuTrainPrices(route.fromCode, route.toCode),
      })),
    ),
    transferLookupsPromise,
  ])

  if (flightLookup.note) notes.push(flightLookup.note)
  const flightTickets: TransportOffer[] = flightLookup.flights.map((flight) => {
    const originAirport = flight.originAirport || flight.origin
    const destinationAirport = flight.destinationAirport || flight.destination
    const transferLabel = flight.transfers === 0
      ? 'прямой'
      : flight.transfers === 1
        ? '1 пересадка'
        : `${flight.transfers} пересадки`
    const departTime = flight.departureAt.length >= 16 ? flight.departureAt.slice(11, 16) : '—'
    const fromStation = `${origin}, ${originAirport}`
    const toStation = `${city}, ${destinationAirport}`
    return {
      id: `travelpayouts-${flight.airline}-${flight.flightNumber}-${flight.departureAt}`,
      mode: 'plane',
      title: `Самолёт · ${flight.airline} ${flight.flightNumber} · ${transferLabel}`,
      fromStation,
      toStation,
      departTime,
      arriveTime: '—',
      transferMinutes: null,
      transferHub: null,
      hasTransfers: flight.transfers > 0,
      durationMinutes: flight.durationMinutes,
      pricePerPerson: flight.price,
      priceSource: 'travelpayouts',
      source: 'travelpayouts',
      link: buildAviasalesLink(flight.link),
      legs: [singleLeg(fromStation, toStation, departTime, '—', flight.durationMinutes, flight.price, 'travelpayouts')],
    }
  })
  if (flightTickets.length) {
    notes.push('цены авиабилетов — из кэша Travelpayouts (за одного пассажира в одну сторону), проверяйте при покупке')
  }

  const pricedRouteKeys = new Set<string>()
  const pricedTrains: TransportOffer[] = []
  const seenTrains = new Set<string>()
  for (const { route, lookup } of trainResults) {
    if (!lookup.trips.length) continue
    pricedRouteKeys.add(`${route.fromCode}|${route.toCode}`)
    const tripLink = buildTutuScheduleLink(lookup.url) || link
    for (const trip of lookup.trips.slice(0, 2)) {
      const trainKey = `${trip.trainNumber}|${trip.departureTime}|${trip.arrivalTime}|${trip.departureStationCode}|${trip.arrivalStationCode}`
      if (seenTrains.has(trainKey)) continue
      seenTrains.add(trainKey)
      const category = trainCategoryLabel(trip.category)
      const fromStation = getTutuStationNameByCode(trip.departureStationCode) || route.fromStation
      const toStation = getTutuStationNameByCode(trip.arrivalStationCode) || route.toStation
      pricedTrains.push({
        id: `tutu-prices-${route.fromCode}-${route.toCode}-${trip.trainNumber}-${trip.departureTime}`.replace(/\s+/g, '-'),
        mode: 'train',
        title: `Поезд · ${trip.trainNumber} · ${category}`,
        fromStation,
        toStation,
        departTime: trip.departureTime,
        arriveTime: trip.arrivalTime || '—',
        transferMinutes: null,
        transferHub: null,
        hasTransfers: false,
        durationMinutes: trip.travelMinutes,
        pricePerPerson: trip.minPrice,
        priceSource: 'tutu-prices',
        source: 'tutu-prices',
        link: tripLink,
        legs: [singleLeg(fromStation, toStation, trip.departureTime, trip.arrivalTime || '—', trip.travelMinutes, trip.minPrice, 'tutu-prices', { trainNumber: trip.trainNumber, category })],
      })
    }
  }
  pricedTrains.sort((a, b) => (a.pricePerPerson ?? Number.POSITIVE_INFINITY) - (b.pricePerPerson ?? Number.POSITIVE_INFINITY))
  if (trainResults.some(({ lookup }) => lookup.note)) {
    notes.push('Туту: цены поездов временно недоступны — показаны только направления')
  }
  if (pricedTrains.length) {
    notes.push('цены поездов — из кэша Туту (минимальная стоимость за одного пассажира, категория указана в названии), проверяйте при покупке')
  }
  const pricedTransfer = transfer && transferComposition && transferLookups
    ? buildPricedTransferTicket(origin, city, transferComposition, transferLookups, link)
    : null
  if (pricedTransfer) {
    notes.push('цены пересадочного маршрута — сумма минимальных цен плеч из кэша Туту (за одного пассажира), проверяйте при покупке')
  }

  const pricedTickets: TransportOffer[] = []
  const pricedCount = Math.max(flightTickets.length, pricedTrains.length)
  for (let index = 0; index < pricedCount; index += 1) {
    if (flightTickets[index]) pricedTickets.push(flightTickets[index])
    if (pricedTrains[index]) pricedTickets.push(pricedTrains[index])
  }
  tickets.push(...pricedTickets)

  const addTrain = (route: (typeof rail)[number], hasTransfers: boolean) => {
    const title = hasTransfers
      ? `Поезд с пересадкой · ${origin} → ${city}`
      : `Поезд · ${route.fromStation} → ${route.toStation}`
    const legs: TransportLeg[] = hasTransfers && transferComposition
      ? [
          singleLeg(transferComposition.first.fromStation, transferComposition.hub, '—', '—', null, null, 'unavailable'),
          singleLeg(transferComposition.hub, transferComposition.second.toStation, '—', '—', null, null, 'unavailable'),
        ]
      : [singleLeg(route.fromStation, route.toStation, '—', '—', null, null, 'unavailable')]
    tickets.push({
      id: `tutu-train-${route.fromCode}-${route.toCode}-${hasTransfers ? 'transfer' : 'direct'}`,
      mode: 'train',
      title,
      fromStation: legs[0].fromStation,
      toStation: legs[legs.length - 1].toStation,
      departTime: '—',
      arriveTime: '—',
      transferMinutes: null,
      transferHub: hasTransfers ? transferComposition?.hub ?? null : null,
      hasTransfers,
      pricePerPerson: null,
      priceSource: 'unavailable',
      source: 'tutu-directions',
      link,
      legs,
    })
  }
  if (direct[0] && !pricedRouteKeys.has(`${direct[0].fromCode}|${direct[0].toCode}`)) {
    addTrain(direct[0], false)
  }
  if (bus) {
    tickets.push({
      id: `tutu-bus-${bus.fromId}-${bus.toId}`,
      mode: 'bus',
      title: `Автобус · ${origin} → ${city}`,
      fromStation: bus.fromStation,
      toStation: bus.toStation,
      departTime: '—',
      arriveTime: '—',
      transferMinutes: null,
      transferHub: null,
      hasTransfers: false,
      pricePerPerson: null,
      priceSource: 'unavailable',
      source: 'tutu-directions',
      link,
      legs: [singleLeg(bus.fromStation, bus.toStation, '—', '—', null, null, 'unavailable')],
    })
  }
  if (transfer) {
    if (pricedTransfer) tickets.push(pricedTransfer.ticket)
    else addTrain(transfer, true)
  }
  if (direct[1] && !pricedRouteKeys.has(`${direct[1].fromCode}|${direct[1].toCode}`)) {
    addTrain(direct[1], false)
  }

  if (!tickets.length) {
    tickets.push({
      id: 'tutu-fallback',
      mode: 'train',
      title: `Направление ${origin} → ${city} · уточнить на Туту`,
      fromStation: origin,
      toStation: city,
      departTime: '—',
      arriveTime: '—',
      transferMinutes: null,
      transferHub: null,
      hasTransfers: false,
      pricePerPerson: null,
      priceSource: 'unavailable',
      source: 'fallback',
      link,
      legs: [singleLeg(origin, city, '—', '—', null, null, 'unavailable')],
    })
  }
  return { tickets, notes }
}

function stayType(category: string): StayOffer['type'] {
  const value = category.toLowerCase()
  if (value.includes('хостел')) return 'hostel'
  if (value.includes('апарт') || value.includes('коттедж') || value.includes('комнат')) return 'apartment'
  if (value.includes('гостевой дом')) return 'private'
  if (value.includes('кемпинг') || value.includes('ферма') || value.includes('глэмпинг') || value.includes('база отдыха') || value.includes('турбаза')) return 'other'
  return 'hotel'
}

function buildStays(city: string): StayOffer[] {
  const hotels = getTutuHotels(city)
  const link = tutuLink()
  if (!hotels.length) {
    return [{
      id: `stay-fallback-${normalizeCityName(city).replace(/\s+/g, '-')}`,
      title: `Жильё в ${city} — подобрать на Туту`,
      type: 'other',
      stars: null,
      area: 'unknown',
      distanceToCenterKm: null,
      pricePerNight: null,
      priceSource: 'unavailable',
      link,
      dietaryMatches: [],
    }]
  }
  const sorted = [...hotels].sort((a, b) => {
    const priceDelta = Number(a.price === null) - Number(b.price === null)
    if (priceDelta !== 0) return priceDelta
    const scoreDelta = (b.score ?? 0) - (a.score ?? 0)
    if (scoreDelta !== 0) return scoreDelta
    return (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY)
  })
  const priced = sorted.filter((hotel) => hotel.price !== null)
  const selection = (priced.length >= 3 ? priced : sorted).slice(0, 24)
  return selection.map((hotel) => ({
    id: `tutu-hotel-${hotel.id}`,
    title: hotel.name,
    type: stayType(hotel.category),
    stars: hotel.stars !== null ? Math.round(hotel.stars) : null,
    area: 'unknown' as const,
    distanceToCenterKm: null,
    address: hotel.address || undefined,
    pricePerNight: hotel.price,
    priceSource: hotel.price !== null ? 'tutu-hotels' as const : 'unavailable' as const,
    link: hotel.url || link,
    dietaryMatches: hotel.facilities.includes('Диетическое меню (по запросу)') ? ['диетическое меню'] : [],
    score: hotel.score,
    image: hotel.image,
  }))
}

export async function collectContext(preferences: TripPreferencesInput): Promise<DataContext> {
  const city = String(preferences.city || 'Санкт-Петербург')
  const origin = String(preferences.origin || 'Москва').trim() || 'Москва'
  const { startDate, endDate, days, start } = travelingDates(preferences)
  const month = seasonMonth(start)
  const unavailable: string[] = []

  const catalog = CITY_CATALOG[city]
  const baseCatalog = catalog ?? []
  const attractions = baseCatalog.filter((item) => isAttractionInSeason(item, month))
  if (!catalog) {
    unavailable.push('для этого города нет проверенного каталога мест')
  } else if (baseCatalog.length !== attractions.length) {
    unavailable.push('часть сезонных объектов закрыта в выбранный период')
  }

  const ugc = UGC_BY_CITY[city] ?? []
  if (!ugc.length) unavailable.push('нет UGC-данных по городу — рейтинги недоступны')

  const weather = buildWeather(startDate, days, month)

  const enrichment = await enrichContext(city, startDate, endDate)
  unavailable.push(...enrichment.notes)

  const staticEvents = EVENT_CATALOG.filter((event) =>
    event.city === city && event.startDate <= endDate && event.endDate >= startDate,
  )
  const events = enrichment.events.length ? enrichment.events : staticEvents
  if (!events.length) unavailable.push('календарь событий на выбранные даты пуст')

  const mergedAttractions = [...attractions]
  const seen = new Set(mergedAttractions.map((item) => item.title.toLowerCase()))
  for (const place of enrichment.places) {
    const key = place.title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    mergedAttractions.push(place)
  }

  const ticketResult = await buildTickets(city, origin, startDate)
  const tickets = ticketResult.tickets
  unavailable.push(...ticketResult.notes)
  const stays = buildStays(city)
  const unpricedTutu = tickets.filter((ticket) => ticket.source === 'tutu-directions')
  const hasPricedTutu = tickets.some((ticket) => ticket.source === 'tutu-prices' && ticket.pricePerPerson !== null)
  if (unpricedTutu.length) {
    if (hasPricedTutu) {
      const hasBus = unpricedTutu.some((ticket) => ticket.mode === 'bus')
      unavailable.push(hasBus
        ? 'стоимость автобуса уточняйте на Туту — в подборке только направление'
        : 'часть направлений поездов показана без цены — стоимость уточняйте на Туту')
    } else {
      unavailable.push('цены на поезда и автобусы не подключены — показаны направления из выгрузки Tutu, расписание и стоимость уточняйте на Туту')
    }
  } else if (tickets.every((ticket) => ticket.priceSource === 'unavailable' && ticket.pricePerPerson === null)) {
    unavailable.push('цены на билеты не подключены — партнёрский API недоступен')
  }
  if (stays.every((stay) => stay.priceSource === 'unavailable')) {
    unavailable.push('цены на жильё не подключены — партнёрский API недоступен')
  } else if (stays.some((stay) => stay.priceSource === 'tutu-hotels')) {
    unavailable.push('цены на жильё — из выгрузки Tutu (базовая стоимость за ночь), итоговую стоимость уточняйте при бронировании')
  }

  return {
    city,
    origin,
    startDate,
    endDate,
    days,
    attractions: mergedAttractions,
    ugc,
    weather,
    events,
    tickets,
    stays,
    unavailable,
    sources: enrichment.sources,
  }
}

export async function collectCityPlaces(city: string): Promise<{
  places: Attraction[]
  sources: Record<string, string>
  notes: string[]
}> {
  const catalog = CITY_CATALOG[city] ?? []
  const enrichment = await enrichPlaces(city)
  const places = [...catalog]
  const seen = new Set(places.map((item) => item.title.toLowerCase()))
  for (const place of enrichment.places) {
    const key = place.title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    places.push(place)
  }
  const placesWithShortTitles = places.map((place) => ({
    ...place,
    shortTitle: place.shortTitle || shortenPlaceTitle(place.title),
  }))
  const notes = [...enrichment.notes]
  if (!catalog.length) notes.push('для этого города нет проверенного локального каталога мест')
  return { places: placesWithShortTitles, sources: enrichment.sources, notes }
}

export function offerBoardId() {
  return crypto.randomUUID()
}
