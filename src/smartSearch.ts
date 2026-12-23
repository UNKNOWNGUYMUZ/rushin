export type CatalogCategory = 'Все' | 'Города' | 'События' | 'Достопримечательности' | 'Локации' | 'Билеты'

export type CatalogEntry = {
  id: string
  title: string
  category: Exclude<CatalogCategory, 'Все'>
  description: string
  city?: string
  tags: string[]
  budget?: string | null
  duration?: string | null
  image?: string
  kind: 'city' | 'attraction' | 'place' | 'event'
}

export type SmartSearchVariant = {
  title: string
  category?: string
  description?: string
}

export type SmartSearchResponse = {
  title: string
  summary: string
  variants: SmartSearchVariant[]
  budget: string | null
  duration: string | null
  canPlan: boolean
  insufficient?: boolean
  offTopic?: boolean
  source?: 'ai' | 'local'
}

export type SmartSearchCatalogItem = {
  title: string
  category: string
  description: string
  city?: string
  tags?: string[]
  budget?: string | null
  duration?: string | null
}

const STOP_WORDS = new Set([
  'а', 'без', 'бы', 'в', 'вам', 'вас', 'вот', 'вы', 'где', 'для', 'до', 'если', 'же', 'за', 'и', 'из',
  'или', 'как', 'какие', 'какой', 'когда', 'куда', 'ли', 'мне', 'меня', 'можно', 'мой', 'моя', 'на',
  'нам', 'нас', 'не', 'но', 'о', 'об', 'он', 'она', 'они', 'от', 'по', 'под', 'при', 'про', 'с', 'со',
  'так', 'там', 'то', 'у', 'хочу', 'хотим', 'это', 'я', 'расскажи', 'составь', 'подбери', 'покажи',
  'пожалуйста', 'съездить', 'поехать', 'отдохнуть', 'путешествие', 'путешествия', 'поездка', 'поездку',
  'маршрут', 'маршрута', 'вариант', 'варианты', 'лучше', 'нужен', 'нужно', 'бюджет', 'рублей', 'руб',
  'день', 'дня', 'дней', 'днями', 'суток', 'сутки',
])

const TRAVEL_SIGNAL = /поезд|путеш|тур|город|отдых|маршрут|билет|отел|жиль|куда|съезд|съездить|день рожден|каникул|отпуск|море|горы|байкал|росси|план|дня|дней|бюджет|руб|₽|экскурс|достопримеч|локац|событ|фестивал|музе|прогул|поездк|визит|поехать|посетить|расскажи|курорт|природ|погод|авиа|самолет|вокзал|кафе|ресторан|шопинг/i

export function normalizeSearchText(value: string) {
  return value
    .toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function getSearchTokens(query: string) {
  return normalizeSearchText(query)
    .split(' ')
    .filter((token) => token.length >= 2)
}

export function getCatalogSearchTokens(query: string) {
  return getSearchTokens(query).filter((token) => !STOP_WORDS.has(token))
}

function tokenMatchesHaystack(token: string, haystack: string) {
  if (haystack.includes(token)) return true
  if (token.length < 5) return false
  const stem = token.slice(0, Math.max(4, token.length - 2))
  return haystack.includes(stem)
}

export function matchesCatalogEntry(entry: CatalogEntry, tokens: string[]) {
  if (!tokens.length) return true
  const haystack = normalizeSearchText([
    entry.title,
    entry.category,
    entry.description,
    entry.city ?? '',
    entry.budget ?? '',
    entry.duration ?? '',
    ...entry.tags,
  ].join(' '))
  return tokens.every((token) => tokenMatchesHaystack(token, haystack))
}

function formatDays(value: number) {
  const mod10 = value % 10
  const mod100 = value % 100
  if (mod10 === 1 && mod100 !== 11) return `${value} день`
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${value} дня`
  return `${value} дней`
}

function parseBudget(query: string) {
  const match = query.match(/(?:до\s*)?(\d[\d\s]{2,})\s*(?:₽|руб(?:лей|ля|ль)?)/i)
  if (!match) return null
  const amount = match[1].replace(/\s+/g, ' ').trim()
  return amount ? `до ${amount} ₽` : null
}

function parseDuration(query: string) {
  const daysMatch = query.match(/(?:на\s+)?(\d+)\s*(?:день|дня|дней|суток|сутки)/i)
  if (daysMatch) {
    const days = Number(daysMatch[1])
    if (Number.isFinite(days) && days > 0) return formatDays(days)
  }
  if (/выходн/i.test(query)) return '2 дня'
  if (/недел/i.test(query)) return '7 дней'
  return null
}

function toVariant(entry: CatalogEntry): SmartSearchVariant {
  return { title: entry.title, category: entry.category, description: entry.description }
}

export function buildLocalSmartResponse(
  query: string,
  currentCity: string,
  catalog: CatalogEntry[],
): SmartSearchResponse {
  const normalized = normalizeSearchText(query)
  const tokens = getSearchTokens(query)
  const meaningfulTokens = tokens.filter((token) => !STOP_WORDS.has(token))
  const budget = parseBudget(query)
  const duration = parseDuration(query)

  const cityEntries = catalog.filter((entry) => entry.kind === 'city')
  const explicitCity = cityEntries.find((entry) => {
    const title = normalizeSearchText(entry.title)
    return title && (normalized.includes(title) || title.split(' ').every((part) => normalized.includes(part)))
  })

  const relatedByCity = explicitCity
    ? catalog.filter((entry) => entry.kind !== 'city' && normalizeSearchText(entry.city ?? '') === normalizeSearchText(explicitCity.title))
    : []

  const matchedEntries = catalog.filter((entry) => {
    if (!meaningfulTokens.length) return false
    return meaningfulTokens.some((token) => matchesCatalogEntry(entry, [token]))
  })

  const currentCityEntry = cityEntries.find((entry) => normalizeSearchText(entry.title) === normalizeSearchText(currentCity))
  const fallbackCities = [
    ...(currentCityEntry ? [currentCityEntry] : []),
    ...cityEntries.filter((entry) => entry !== currentCityEntry),
  ].slice(0, 4)

  const hasTravelSignal = TRAVEL_SIGNAL.test(query)
  if (!hasTravelSignal && !explicitCity && !matchedEntries.length) {
    return {
      title: 'Я помогаю с путешествиями по России',
      summary: 'Я специализируюсь на туризме и отдыхе. Расскажите, куда хотите поехать или какой формат поездки рассматриваете, — подберу направление и помогу составить маршрут.',
      variants: [],
      budget: null,
      duration: null,
      canPlan: false,
      offTopic: true,
      source: 'local',
    }
  }

  const contextPhrase = [
    duration ? `на ${duration}` : '',
    budget ? `с бюджетом ${budget}` : '',
  ].filter(Boolean).join(' ')

  if (explicitCity) {
    const variants = [explicitCity, ...relatedByCity]
      .filter((entry, index, entries) => entries.findIndex((item) => normalizeSearchText(item.title) === normalizeSearchText(entry.title)) === index)
      .slice(0, 4)
      .map(toVariant)
    const budgetLabel = explicitCity.budget || budget
    const durationLabel = explicitCity.duration || duration
    const catalogFacts = [
      explicitCity.budget ? explicitCity.budget : '',
      explicitCity.duration ? explicitCity.duration : '',
    ].filter(Boolean).join(', ')
    return {
      title: `Коротко о городе ${explicitCity.title}`,
      summary: `${explicitCity.title} — ${explicitCity.description}.${catalogFacts ? ` В каталоге: ${catalogFacts}.` : ''}${contextPhrase ? ` Учту ${contextPhrase} при планировании.` : ''}`,
      variants,
      budget: budgetLabel,
      duration: durationLabel,
      canPlan: true,
      source: 'local',
    }
  }

  if (matchedEntries.length) {
    const variants = matchedEntries.slice(0, 4).map(toVariant)
    const entryBudget = matchedEntries.find((entry) => entry.budget)?.budget ?? null
    const entryDuration = matchedEntries.find((entry) => entry.duration)?.duration ?? null
    return {
      title: 'Нашёл подходящие варианты в каталоге',
      summary: `По вашему запросу в каталоге приложения есть: ${variants.map((item) => item.title).join(', ')}.${contextPhrase ? ` Могу помочь собрать поездку ${contextPhrase}.` : ' Можно перейти к планированию маршрута.'}${/день рожден/i.test(query) && !matchedEntries.some((entry) => entry.kind === 'event') ? ' Точную программу под конкретное событие лучше уточнить при планировании.' : ''}`,
      variants,
      budget: entryBudget || budget,
      duration: entryDuration || duration,
      canPlan: true,
      source: 'local',
    }
  }

  const fallbackVariants = fallbackCities.map(toVariant)
  const isIdeaRequest = /куда|съездить|поехать|отдохнуть|день рожден|маршрут|поездк|отпуск|каникул|идеи|вариант/i.test(query)
  if (isIdeaRequest) {
    return {
      title: 'Идеи для поездки',
      summary: `${contextPhrase ? `Могу помочь собрать поездку ${contextPhrase}. ` : 'Могу предложить направления для поездки. '}В каталоге приложения есть:${fallbackVariants.length ? ` ${fallbackVariants.map((item) => item.title).join(', ')}.` : ''}${/день рожден/i.test(query) ? ' Точную программу под день рождения уточним при планировании.' : ' Город, даты и интересы уточним при планировании маршрута.'}`,
      variants: fallbackVariants,
      budget,
      duration,
      canPlan: true,
      insufficient: false,
      source: 'local',
    }
  }
  return {
    title: 'Недостаточно данных для точного ответа',
    summary: `В каталоге приложения пока нет данных по вашему запросу${contextPhrase ? ` ${contextPhrase}` : ''}. Вот направления, которые можно рассмотреть:${fallbackVariants.length ? ` ${fallbackVariants.map((item) => item.title).join(', ')}.` : ''} Уточните город, даты или интересы — и я помогу собрать маршрут.`,
    variants: fallbackVariants,
    budget,
    duration,
    canPlan: true,
    insufficient: true,
    source: 'local',
  }
}
