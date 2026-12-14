import type { Attraction } from '../dataLayer.js'
import { cached, fetchJson } from './common.js'

type NominatimItem = {
  place_id?: number
  display_name?: string
  name?: string
  lat?: string
  lon?: string
  category?: string
  type?: string
  extratags?: Record<string, string>
}

const QUERIES = ['музей', 'парк', 'достопримечательность', 'театр', 'памятник']

const CATEGORY_MAP: Record<string, { category: string; durationMin: number; indoor: boolean }> = {
  museum: { category: 'Музеи', durationMin: 120, indoor: true },
  gallery: { category: 'Музеи', durationMin: 90, indoor: true },
  park: { category: 'Парки', durationMin: 90, indoor: false },
  garden: { category: 'Парки', durationMin: 90, indoor: false },
  theatre: { category: 'Культура', durationMin: 150, indoor: true },
  attraction: { category: 'Архитектура', durationMin: 60, indoor: false },
  monument: { category: 'Архитектура', durationMin: 45, indoor: false },
  memorial: { category: 'История', durationMin: 45, indoor: false },
}

function categoryFor(type: string | undefined): { category: string; durationMin: number; indoor: boolean } {
  return CATEGORY_MAP[type ?? ''] ?? CATEGORY_MAP.attraction
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function fetchNominatimPlaces(city: string): Promise<Attraction[]> {
  return cached(`nominatim:${city}`, 6 * 60 * 60 * 1000, async () => {
    const fetchedAt = new Date().toISOString()
    const places: Attraction[] = []
    const seen = new Set<string>()

    for (const query of QUERIES) {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&addressdetails=0&extratags=1&q=${encodeURIComponent(`${query} ${city}`)}`
      let items: NominatimItem[] = []
      try {
        items = await fetchJson<NominatimItem[]>(url, {}, 15_000)
      } catch (error) {
        console.error('nominatim query failed', query, error)
        continue
      }

      for (const item of items) {
        const title = (item.name || item.display_name || '').split(',')[0].trim()
        const lat = Number(item.lat)
        const lng = Number(item.lon)
        if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) continue
        const key = title.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)

        const meta = categoryFor(item.type)
        const website = item.extratags?.website || item.extratags?.['contact:website']

        places.push({
          id: `osm-${item.place_id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
          city,
          title,
          category: meta.category,
          openHours: item.extratags?.opening_hours || 'нет данных',
          seasonality: 'нет данных',
          ticketPrice: null,
          currency: 'RUB',
          lat,
          lng,
          durationMin: meta.durationMin,
          indoor: meta.indoor,
          accessibility: 'unknown',
          provider: 'osm',
          sourceUrl: website || `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}`,
          fetchedAt,
        })
      }

      await sleep(1100)
    }

    return places
  })
}
