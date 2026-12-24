import type { HomePlace } from './api'

export function shortenPlaceTitle(raw: string): string {
  let value = raw.replace(/\s+/g, ' ').trim()
  if (!value) return raw

  if (/^(?:филиал|обособленное подразделение|структурное подразделение)(?:\s|$)/i.test(value)) {
    const parts = value.split(/\s+[-—–]\s+/)
    if (parts.length > 1) value = parts[parts.length - 1].trim()
  }

  const startsWithLegalForm = /^(?:федеральн|государственн|муниципальн|областн|краев|автономн|бюджетн|казенн|городск|районн)/i.test(value)
  if (startsWithLegalForm) {
    const quoted = value.match(/[«"]([^»"]+)[»"]/)
    if (quoted && quoted[1].trim().length >= 4) {
      value = quoted[1].trim()
    } else {
      value = value.replace(
        /^(?:(?:федеральное|государственное|муниципальное|областное|краевое|автономное|бюджетное|казенное|городское|районное)\s+){1,5}(?:учреждение|организация)(?:\s+культуры(?:\s+и\s+искусства)?)?\s+/i,
        '',
      ).trim()
      value = value.replace(/\s+(?:Министерства|Федерального|федерального)\s+.*$/i, '').trim()
    }
  }

  value = value.replace(/\s+(?:Федерального|федерального)\s+государственного\s+.*$/i, '').trim()
  value = value.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
  value = value.replace(/,?\s+(?:имени|им\.)\s+[^,;]+/i, '').trim()
  value = value.replace(/\s+[-—–]\s+(?:филиал|отдел|структурное подразделение|обособленное подразделение).*$/i, '').trim()

  if (value.includes(',')) {
    const first = value.split(',')[0].trim()
    if (first.length >= 8 && first.split(/\s+/).length >= 2) value = first
  }

  if (value.length > 64) {
    const words = value.split(' ')
    let shortened = ''
    for (const word of words) {
      const next = shortened ? `${shortened} ${word}` : word
      if (next.length > 60) break
      shortened = next
    }
    value = shortened
      ? `${shortened.replace(/[,;:]+$/, '')}…`
      : `${value.slice(0, 60).trim()}…`
  }

  return value || raw.trim()
}

export function placeDisplayTitle(place: HomePlace): string {
  return place.shortTitle?.trim() || shortenPlaceTitle(place.title)
}

export function placeAttribution(place: HomePlace): string {
  if (!place.image) return ''
  const author = place.imageAuthor?.trim() || 'Wikimedia Commons'
  const license = place.imageLicense?.trim()
  return license ? `Фото: ${author}, ${license}` : `Фото: ${author}`
}
