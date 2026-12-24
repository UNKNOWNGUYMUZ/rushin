import { fetchJson } from './common.js'

export type CommonsImage = {
  imageUrl: string
  author: string
  license: string
  creditUrl: string
}

type CommonsPage = {
  title?: string
  missing?: string
  imageinfo?: Array<{
    thumburl?: string
    url?: string
    descriptionurl?: string
    extmetadata?: Record<string, { value?: string }>
  }>
}

type CommonsResponse = {
  query?: {
    normalized?: Array<{ from?: string; to?: string }>
    pages?: Record<string, CommonsPage>
  }
}

function stripHtml(value: string): string {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ')
    .trim()
}

export function isAllowedCommonsLicense(value: string): boolean {
  const normalized = value
    .toUpperCase()
    .replace(/[_–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!normalized) return false
  if (/\bNC\b|\bND\b|NONCOMMERCIAL|NO.?DERIV/i.test(normalized)) return false
  return /(CC0|CC BY|CC-BY|PUBLIC DOMAIN|\bPD\b|PD-)/.test(normalized)
}

function normalizeTitle(value: string): string {
  return value.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function commonsFileTitleFromUrl(value: string): string | null {
  try {
    const url = new URL(value)
    const marker = '/wiki/Special:FilePath/'
    const index = url.pathname.indexOf(marker)
    if (index < 0) return null
    const fileName = decodeURIComponent(url.pathname.slice(index + marker.length))
    return fileName ? `File:${fileName}` : null
  } catch {
    return null
  }
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

export async function fetchCommonsImages(
  imageUrls: string[],
): Promise<Map<string, CommonsImage>> {
  const result = new Map<string, CommonsImage>()
  const byTitle = new Map<string, string[]>()
  for (const imageUrl of imageUrls) {
    const title = commonsFileTitleFromUrl(imageUrl)
    if (!title) continue
    const key = normalizeTitle(title)
    const list = byTitle.get(key) ?? []
    list.push(imageUrl)
    byTitle.set(key, list)
  }

  const entries = [...byTitle.entries()].map(([key, urls]) => ({
    key,
    urls,
    title: commonsFileTitleFromUrl(urls[0]) ?? key,
  }))

  for (const group of chunks(entries, 40)) {
    try {
      const params = new URLSearchParams({
        action: 'query',
        format: 'json',
        origin: '*',
        prop: 'imageinfo',
        iiprop: 'url|extmetadata',
        iiurlwidth: '480',
        titles: group.map((entry) => entry.title).join('|'),
      })
      const data = await fetchJson<CommonsResponse>(
        `https://commons.wikimedia.org/w/api.php?${params.toString()}`,
        {},
        15_000,
      )
      const pages = Object.values(data.query?.pages ?? {})
      const pageByTitle = new Map<string, CommonsPage>()
      for (const page of pages) {
        if (page.title) pageByTitle.set(normalizeTitle(page.title), page)
      }
      for (const normalized of data.query?.normalized ?? []) {
        if (!normalized.from || !normalized.to) continue
        const page = pageByTitle.get(normalizeTitle(normalized.to))
        if (page) pageByTitle.set(normalizeTitle(normalized.from), page)
      }

      for (const entry of group) {
        const page = pageByTitle.get(entry.key)
        const info = page?.imageinfo?.[0]
        if (!page || page.missing !== undefined || !info) continue
        const meta = info.extmetadata ?? {}
        const license = stripHtml(meta.LicenseShortName?.value || meta.UsageTerms?.value || meta.License?.value || '')
        if (!isAllowedCommonsLicense(license)) continue
        const imageUrl = info.thumburl || info.url
        if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) continue
        const author = stripHtml(meta.Artist?.value || meta.Credit?.value || '') || 'Wikimedia Commons'
        const creditUrl = info.descriptionurl
          || `https://commons.wikimedia.org/wiki/${encodeURIComponent(entry.title.replace(/_/g, ' ').replace(/ /g, '_'))}`
        const image: CommonsImage = {
          imageUrl: imageUrl.replace(/^http:\/\//i, 'https://'),
          author: author.slice(0, 120),
          license,
          creditUrl,
        }
        for (const url of entry.urls) result.set(url, image)
      }
    } catch (error) {
      console.error('wikimedia commons image lookup failed', error)
    }
  }

  return result
}
