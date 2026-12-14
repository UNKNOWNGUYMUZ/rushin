import type { CityEvent } from '../dataLayer.js'
import { cached, fetchJson } from './common.js'

type CulturePlace = {
  title?: string
  address?: string
  locale?: { title?: string }
}

type CultureItem = {
  _id?: string
  title?: string
  startDate?: string
  endDate?: string
  priceMin?: number
  places?: CulturePlace[]
  rubrics?: Array<{ title?: string; name?: string }>
  isAccessible?: boolean
}

type CultureResponse = {
  items?: CultureItem[]
}

function datePart(value: string | undefined): string {
  if (!value) return ''
  return value.slice(0, 10)
}

export async function fetchCultureEvents(
  city: string,
  startDate: string,
  endDate: string,
): Promise<CityEvent[]> {
  const key = `culture:${city}:${startDate}:${endDate}`
  return cached(key, 60 * 60 * 1000, async () => {
    const fetchedAt = new Date().toISOString()
    const needle = city.toLowerCase()
    const events: CityEvent[] = []
    const seen = new Set<string>()

    for (let page = 1; page <= 2; page += 1) {
      const url = `https://www.culture.ru/api/events?limit=100&page=${page}&sort=-startDate`
      const data = await fetchJson<CultureResponse>(url, {}, 15_000)

      for (const item of data.items ?? []) {
        const id = item._id
        const title = item.title?.trim()
        if (!id || !title) continue

        const inCity = (item.places ?? []).some((place) => {
          const haystack = `${place.address ?? ''} ${place.locale?.title ?? ''}`.toLowerCase()
          return haystack.includes(needle)
        })
        if (!inCity) continue

        const start = datePart(item.startDate)
        const end = datePart(item.endDate) || start
        if (!start) continue
        if (start > endDate || end < startDate) continue
        if (seen.has(id)) continue
        seen.add(id)

        events.push({
          id: `culture-${id}`,
          city,
          title,
          category: item.rubrics?.[0]?.title || item.rubrics?.[0]?.name || 'Событие',
          startDate: start,
          endDate: end,
          provider: 'culture',
          sourceUrl: `https://www.culture.ru/events/${id}`,
          fetchedAt,
        })
      }
    }

    return events
  })
}
