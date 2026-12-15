import type { Attraction, CityEvent } from '../dataLayer.js'
import { fetchCultureEvents } from './culture.js'
import { fetchNominatimPlaces } from './nominatim.js'
import { fetchWikidataPlaces } from './wikidata.js'
import { fetchGoskatalogMuseums } from './goskatalog.js'
import { fetchEgroknPlaces } from './egrokn.js'
import { fetchProCultureEvents, procultureConfigured } from './proculture.js'
import { fetchFiasCityAddress, fiasConfigured } from './fias.js'

export type EnrichmentResult = {
  places: Attraction[]
  events: CityEvent[]
  notes: string[]
  sources: Record<string, string>
}

export type PlacesResult = {
  places: Attraction[]
  notes: string[]
  sources: Record<string, string>
}

export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  'Санкт-Петербург': { lat: 59.9343, lng: 30.3351 },
  'Москва': { lat: 55.7558, lng: 37.6173 },
  'Казань': { lat: 55.7963, lng: 49.1088 },
  'Сочи': { lat: 43.6028, lng: 39.7342 },
  'Владивосток': { lat: 43.1155, lng: 131.8855 },
  'Калининград': { lat: 54.7104, lng: 20.4522 },
  'Екатеринбург': { lat: 56.8389, lng: 60.6057 },
  'Новосибирск': { lat: 55.0084, lng: 82.9357 },
  'Нижний Новгород': { lat: 56.3269, lng: 44.0059 },
  'Самара': { lat: 53.1959, lng: 50.1002 },
  'Ростов-на-Дону': { lat: 47.2357, lng: 39.7015 },
  'Краснодар': { lat: 45.0355, lng: 38.9753 },
  'Уфа': { lat: 54.7388, lng: 55.9721 },
  'Иркутск': { lat: 52.2871, lng: 104.305 },
  'Мурманск': { lat: 68.9585, lng: 33.0827 },
  'Ярославль': { lat: 57.6261, lng: 39.8845 },
  'Пермь': { lat: 58.0105, lng: 56.2502 },
  'Воронеж': { lat: 51.7682, lng: 39.2385 },
  'Тюмень': { lat: 57.1522, lng: 65.5272 },
}

function mergeUniquePlaces(base: Attraction[], extra: Attraction[]): Attraction[] {
  const result = [...base]
  const seen = new Set(result.map((place) => place.title.toLowerCase()))
  for (const place of extra) {
    const key = place.title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(place)
  }
  return result
}

async function loadBasePlaces(
  city: string,
  center: { lat: number; lng: number } | undefined,
  notes: string[],
): Promise<Attraction[]> {
  if (center) {
    try {
      const wiki = await fetchWikidataPlaces(city, center)
      if (wiki.length) return wiki
    } catch (error) {
      console.error('wikidata provider failed', error)
    }
  }

  try {
    const osm = await fetchNominatimPlaces(city)
    if (osm.length) return osm
    notes.push('OpenStreetMap не вернул объектов по городу')
  } catch (error) {
    console.error('nominatim provider failed', error)
    notes.push('Wikidata и OpenStreetMap недоступны — места показаны из локального каталога')
  }

  return []
}

export async function enrichPlaces(city: string): Promise<PlacesResult> {
  const notes: string[] = []
  const sources: Record<string, string> = {}
  const center = CITY_CENTERS[city]

  if (!center) {
    notes.push('для этого города нет координат — часть внешних источников мест не подключена')
  }

  const basePromise = loadBasePlaces(city, center, notes)

  const museumsPromise = fetchGoskatalogMuseums(city, center).catch((error: unknown) => {
    console.error('goskatalog provider failed', error)
    notes.push('Госкаталог Музейного фонда РФ недоступен — музеи показаны без него')
    return [] as Attraction[]
  })

  const egroknPromise = fetchEgroknPlaces(city).catch((error: unknown) => {
    console.error('egrokn provider failed', error)
    notes.push('ЕГРОКН: выгрузка недоступна — укажите прямую ссылку EGROKN_DATA_URL')
    return [] as Attraction[]
  })

  const [base, museums, egrokn] = await Promise.all([basePromise, museumsPromise, egroknPromise])

  const places = mergeUniquePlaces(mergeUniquePlaces(base, museums), egrokn)

  if (base.length) sources.places = base[0].provider === 'wikidata' ? 'wikidata' : 'openstreetmap'
  if (museums.length) { sources.museums = 'goskatalog'; sources.places = sources.places || 'goskatalog' }
  if (egrokn.length) { sources.heritage = 'egrokn'; sources.places = sources.places || 'egrokn' }

  return { places, notes, sources }
}

export async function enrichContext(
  city: string,
  startDate: string,
  endDate: string,
): Promise<EnrichmentResult> {
  const notes: string[] = []
  const sources: Record<string, string> = {}

  const placesResult = await enrichPlaces(city)
  notes.push(...placesResult.notes)
  Object.assign(sources, placesResult.sources)

  const eventsPromise = fetchCultureEvents(city, startDate, endDate).catch((error: unknown) => {
    console.error('culture provider failed', error)
    notes.push('Culture.RU недоступна — события показаны только из локального календаря')
    return [] as CityEvent[]
  })

  const proculturePromise = fetchProCultureEvents(city, startDate, endDate).catch((error: unknown) => {
    console.error('proculture provider failed', error)
    if (procultureConfigured()) {
      notes.push('PRO.Культура.РФ недоступна — события показаны из других источников')
    } else {
      notes.push('PRO.Культура.РФ не подключена — не задан PRO_CULTURE_API_KEY')
    }
    return [] as CityEvent[]
  })

  const fiasPromise = fiasConfigured()
    ? fetchFiasCityAddress(city)
        .then(() => null)
        .catch((error: unknown) => {
          console.error('fias provider failed', error)
          return 'ФИАС недоступна — адрес города не проверен'
        })
    : Promise.resolve(null)

  const [cultureEvents, procultureEvents, fiasNote] = await Promise.all([
    eventsPromise,
    proculturePromise,
    fiasPromise,
  ])

  const events = [...cultureEvents]
  const seenEvents = new Set(events.map((event) => `${event.title.toLowerCase()}|${event.startDate}`))
  for (const event of procultureEvents) {
    const key = `${event.title.toLowerCase()}|${event.startDate}`
    if (seenEvents.has(key)) continue
    seenEvents.add(key)
    events.push(event)
  }

  const eventSources = new Set<string>()
  if (cultureEvents.length) eventSources.add('culture.ru')
  if (procultureEvents.length) eventSources.add('proculture')
  if (eventSources.size) sources.events = [...eventSources].join('+')
  if (!events.length) notes.push('события по городу на выбранные даты не найдены')

  if (fiasNote) notes.push(fiasNote)
  else if (fiasConfigured()) sources.fias = 'fias'
  else notes.push('ФИАС не подключена — не задан FIAS_API_TOKEN')

  return { places: placesResult.places, events, notes, sources }
}
