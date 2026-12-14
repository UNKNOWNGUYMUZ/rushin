import type { Attraction } from '../dataLayer.js'
import { cached, fetchJson } from './common.js'

type SparqlBinding = {
  item?: { value: string }
  itemLabel?: { value: string }
  coord?: { value: string }
  type?: { value: string }
  website?: { value: string }
}

type SparqlResponse = {
  results?: { bindings?: SparqlBinding[] }
}

const TYPE_MAP: Record<string, { category: string; durationMin: number; indoor: boolean }> = {
  Q33506: { category: 'Музеи', durationMin: 120, indoor: true },
  Q207694: { category: 'Музеи', durationMin: 120, indoor: true },
  Q22698: { category: 'Парки', durationMin: 90, indoor: false },
  Q167346: { category: 'Парки', durationMin: 90, indoor: false },
  Q4989906: { category: 'Архитектура', durationMin: 45, indoor: false },
  Q16970: { category: 'Архитектура', durationMin: 60, indoor: true },
  Q23413: { category: 'История', durationMin: 120, indoor: false },
  Q24354: { category: 'Культура', durationMin: 150, indoor: true },
  Q43501: { category: 'Развлечения', durationMin: 180, indoor: false },
}

const TYPE_IDS = Object.keys(TYPE_MAP).map((id) => `wd:${id}`).join(' ')

function parsePoint(value: string): { lat: number; lng: number } | null {
  const match = /Point\(([-\d.]+)\s+([-\d.]+)\)/.exec(value)
  if (!match) return null
  const lng = Number(match[1])
  const lat = Number(match[2])
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

function qidFromUri(uri: string): string {
  return uri.split('/').pop() || uri
}

export async function fetchWikidataPlaces(
  city: string,
  center: { lat: number; lng: number },
  radiusKm = 12,
): Promise<Attraction[]> {
  const key = `wikidata:${city}:${center.lat.toFixed(3)}:${center.lng.toFixed(3)}:${radiusKm}`
  return cached(key, 6 * 60 * 60 * 1000, async () => {
    const query = `
SELECT ?item ?itemLabel ?coord ?type ?website WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord.
    bd:serviceParam wikibase:center "Point(${center.lng} ${center.lat})"^^geo:wktLiteral.
    bd:serviceParam wikibase:radius "${radiusKm}".
  }
  ?item wdt:P31 ?type.
  VALUES ?type { ${TYPE_IDS} }
  OPTIONAL { ?item wdt:P856 ?website. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ru,en". }
}
LIMIT 60`

    const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`
    const data = await fetchJson<SparqlResponse>(
      url,
      { headers: { Accept: 'application/sparql-results+json' } },
      15_000,
    )
    const fetchedAt = new Date().toISOString()
    const places: Attraction[] = []

    for (const binding of data.results?.bindings ?? []) {
      const qid = qidFromUri(binding.item?.value ?? '')
      const title = binding.itemLabel?.value?.trim()
      const point = binding.coord?.value ? parsePoint(binding.coord.value) : null
      const typeId = qidFromUri(binding.type?.value ?? '')
      const meta = TYPE_MAP[typeId]
      if (!qid || !title || !point || !meta) continue
      if (places.some((place) => place.id === `wd-${qid}`)) continue

      places.push({
        id: `wd-${qid}`,
        city,
        title,
        category: meta.category,
        openHours: 'нет данных',
        seasonality: 'нет данных',
        ticketPrice: null,
        currency: 'RUB',
        lat: point.lat,
        lng: point.lng,
        durationMin: meta.durationMin,
        indoor: meta.indoor,
        accessibility: 'unknown',
        provider: 'wikidata',
        sourceUrl: `https://www.wikidata.org/wiki/${qid}`,
        fetchedAt,
      })
    }

    return places
  })
}
