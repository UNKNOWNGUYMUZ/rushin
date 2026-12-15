import type { WeatherDay } from '../dataLayer.js'
import { cached, fetchJson } from './common.js'

type OpenMeteoResponse = {
  daily?: {
    time?: string[]
    temperature_2m_max?: number[]
    temperature_2m_min?: number[]
    precipitation_probability_max?: Array<number | null>
    weather_code?: number[]
  }
}

export function mapWeatherCode(code: number, tempMax: number): WeatherDay['condition'] {
  if (code >= 71 && code <= 77) return 'snow'
  if (code === 85 || code === 86) return 'snow'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain'
  if (tempMax <= -1) return 'frost'
  if (tempMax >= 30) return 'heat'
  if (code <= 1) return 'sunny'
  return 'cloudy'
}

const HORIZON_DAYS = 15

export function isForecastAvailable(startDate: string): boolean {
  const start = new Date(`${startDate}T00:00:00Z`).getTime()
  if (!Number.isFinite(start)) return false
  const today = new Date()
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  const daysAhead = Math.floor((start - todayUtc) / 86_400_000)
  return daysAhead >= -1 && daysAhead <= HORIZON_DAYS
}

export async function fetchWeatherForecast(
  center: { lat: number; lng: number },
  startDate: string,
  endDate: string,
): Promise<WeatherDay[] | null> {
  if (!isForecastAvailable(startDate)) return null

  const key = `weather:${center.lat.toFixed(2)}:${center.lng.toFixed(2)}:${startDate}:${endDate}`
  return cached(key, 60 * 60 * 1000, async () => {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code` +
      `&timezone=auto&start_date=${startDate}&end_date=${endDate}`

    const data = await fetchJson<OpenMeteoResponse>(url, {}, 12_000)
    const daily = data.daily
    const times = daily?.time ?? []
    if (!times.length) return null

    const fetchedAt = new Date().toISOString()
    const days: WeatherDay[] = []
    for (let i = 0; i < times.length; i += 1) {
      const tempMax = daily?.temperature_2m_max?.[i] ?? 0
      const tempMin = daily?.temperature_2m_min?.[i] ?? 0
      const precip = daily?.precipitation_probability_max?.[i] ?? 0
      const code = daily?.weather_code?.[i] ?? 0
      days.push({
        date: times[i],
        condition: mapWeatherCode(code, tempMax),
        tempMin,
        tempMax,
        precipitationChance: precip ?? 0,
        kind: 'forecast',
        provider: 'open-meteo',
        fetchedAt,
      })
    }
    return days
  })
}
