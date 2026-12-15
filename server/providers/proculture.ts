import type { CityEvent } from '../dataLayer.js'
import { cached, fetchJson } from './common.js'

type ProCulturePlace = {
  title?: string
  address?: string
  locale?: { title?: string } | string
}

type ProCultureItem = {
  _id?: string | number
  id?: string | number
  title?: string
  name?: string
  startDate?: string
  endDate?: string
  dateStart?: string
  dateEnd?: string
  places?: ProCulturePlace[]
  categories?: Array<{ title?: string; name?: string }>
  rubrics?: Array<{ title?: string; name?: string }>
}

type ProCultureResponse = {
  items?: ProCultureItem[]
  events?: ProCultureItem[]
  data?: ProCultureItem[]
}

export function procultureConfigured(): boolean {
  return Boolean(process.env.PRO_CULTURE_API_KEY)
}

function datePart(value: string | undefined): string {
  if (!value) return ''
  return value.slice(0, 10)
}

function localeTitle(place: ProCulturePlace): string {
  if (typeof place.locale === 'string') return place.locale
  return place.locale?.title ?? ''
}

export async function fetchProCultureEvents(
  city: string,
  startDate: string,
  endDate: string,
): Promise<CityEvent[]> {
  const key = process.env.PRO_CULTURE_API_KEY
  if (!key) throw new Error('PRO_CULTURE_API_KEY не задан')

  const cacheKey = `proculture:${city}:${startDate}:${endDate}`
  return cached(cacheKey, 60 * 60 * 1000, async () => {
    const fetchedAt = new Date().toISOString()
    const needle = city.toLowerCase()
    const events: CityEvent[] = []
    const seen = new Set<string>()

    for (let page = 1; page <= 2; page += 1) {
      const url = `https://pro.culture.ru/api/2.4/events?apiKey=${encodeURIComponent(key)}&limit=100&page=${page}`
      const data = await fetchJson<ProCultureResponse>(url, {}, 15_000)
      const items = Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.events)
          ? data.events
          : Array.isArray(data.data)
            ? data.data
            : []

      for (const item of items) {
        const rawId = item._id ?? item.id
        const title = (item.title || item.name || '').trim()
        if (rawId === undefined || rawId === null || !title) continue
        const id = String(rawId)
        if (seen.has(id)) continue

        const inCity = (item.places ?? []).some((place) => {
          const haystack = `${place.title ?? ''} ${place.address ?? ''} ${localeTitle(place)}`.toLowerCase()
          return haystack.includes(needle)
        })
        if (!inCity) continue

        const start = datePart(item.startDate || item.dateStart)
        const end = datePart(item.endDate || item.dateEnd) || start
        if (!start) continue
        if (start > endDate || end < startDate) continue
        seen.add(id)

        events.push({
          id: `proculture-${id}`,
          city,
          title,
          category: item.rubrics?.[0]?.title || item.rubrics?.[0]?.name || item.categories?.[0]?.title || item.categories?.[0]?.name || 'Событие',
          startDate: start,
          endDate: end,
          provider: 'proculture',
          sourceUrl: `https://pro.culture.ru/event/${id}`,
          fetchedAt,
        })
      }
    }

    return events
  })
}
