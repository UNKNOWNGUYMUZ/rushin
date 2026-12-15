import { cached, fetchJson } from './common.js'

type FiasAddress = {
  full_name?: string
  region_code?: number
  path?: string
}

type FiasResponse = {
  addresses?: FiasAddress[]
}

export type FiasCityAddress = {
  fullName: string
  regionCode: number | null
}

export function fiasConfigured(): boolean {
  return Boolean(process.env.FIAS_API_TOKEN)
}

export async function fetchFiasCityAddress(city: string): Promise<FiasCityAddress | null> {
  const token = process.env.FIAS_API_TOKEN
  if (!token) throw new Error('FIAS_API_TOKEN не задан')

  return cached(`fias:${city}`, 24 * 60 * 60 * 1000, async () => {
    const url = `https://fias-public-service.nalog.ru/api/spas/v2.0/SearchAddressItems?search_string=${encodeURIComponent(city)}&address_type=1`
    const data = await fetchJson<FiasResponse>(url, { headers: { 'master-token': token } }, 12_000)
    const items = data.addresses ?? []
    const needle = city.toLowerCase()
    const hit = items.find((item) => item.full_name?.toLowerCase().includes(needle)) ?? items[0]
    if (!hit?.full_name) return null
    return { fullName: hit.full_name, regionCode: hit.region_code ?? null }
  })
}
