import type { Attraction, CityEvent, WeatherDay } from '../dataLayer.js'
import { fetchCultureEvents } from './culture.js'
import { fetchNominatimPlaces } from './nominatim.js'
import { fetchWeatherForecast } from './weather.js'
import { fetchWikidataPlaces } from './wikidata.js'

export type EnrichmentResult = {
  places: Attraction[]
  events: CityEvent[]
  weather: WeatherDay[]
  notes: string[]
  sources: Record<string, string>
}

const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  'Санкт-Петербург': { lat: 59.9343, lng: 30.3351 },
  'Москва': { lat: 55.7558, lng: 37.6173 },
  'Казань': { lat: 55.7963, lng: 49.1088 },
  'Сочи': { lat: 43.6028, lng: 39.7342 },
}

async function loadPlaces(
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

export async function enrichContext(
  city: string,
  startDate: string,
  endDate: string,
): Promise<EnrichmentResult> {
  const notes: string[] = []
  const sources: Record<string, string> = {}
  const center = CITY_CENTERS[city]

  if (!center) {
    notes.push('для этого города нет координат — внешние источники мест не подключены')
  }

  const placesPromise = loadPlaces(city, center, notes)

  const eventsPromise = fetchCultureEvents(city, startDate, endDate).catch((error: unknown) => {
    console.error('culture provider failed', error)
    notes.push('Culture.RU недоступна — события показаны только из локального календаря')
    return [] as CityEvent[]
  })

  const weatherPromise = center
    ? fetchWeatherForecast(center, startDate, endDate).catch((error: unknown) => {
        console.error('weather provider failed', error)
        notes.push('погодный сервис недоступен — показана климатическая оценка')
        return [] as WeatherDay[]
      })
    : Promise.resolve([] as WeatherDay[])

  const [places, events, weatherResult] = await Promise.all([placesPromise, eventsPromise, weatherPromise])
  const weather = weatherResult ?? []

  if (places.length) sources.places = places[0].provider === 'wikidata' ? 'wikidata' : 'openstreetmap'
  if (events.length) sources.events = 'culture.ru'
  else notes.push('Culture.RU: подходящих событий по городу не найдено')
  if (weather.length) sources.weather = 'open-meteo'

  return { places, events, weather, notes, sources }
}
