import type { Attraction, DataContext, StayOffer, TransportOffer, TripPreferencesInput } from './dataLayer.js'

export type ScoredAttraction = {
  attraction: Attraction
  score: number
  reasons: string[]
}

export type PlannedDay = {
  index: number
  date: string
  title: string
  theme: string
  totalMinutes: number
  distanceKm: number
  weatherNote: string
  stops: Array<{
    attraction: Attraction
    arriveBy: string
    durationMin: number
    ticketPrice: number | null
    logiсticNote: string
  }>
}

export type MlResult = {
  ranked: ScoredAttraction[]
  days: PlannedDay[]
  tickets: TransportOffer[]
  stays: StayOffer[]
  contextNotes: string[]
  budgetPlan: { perDay: number; attractions: number; food: number; remainder: number }
  collaborativeMatches: number
}

export type HistoryTrip = {
  city?: string
  groupType?: string
  interests?: string[]
  pace?: string
}

const PACE_LIMITS: Record<string, number> = {
  'Не спеша': 3,
  'Сбалансированно': 5,
  'Увидеть максимум': 6,
}

const FOOD_PER_DAY = 1800

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function haversineKm(a: Attraction, b: Attraction) {
  const toRad = (value: number) => (value * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

function interestMatch(attraction: Attraction, interests: string[]) {
  if (!interests.length) return 0
  const normalized = attraction.category.toLowerCase()
  return interests.some((interest) => normalized.includes(interest.toLowerCase())) ? 1 : 0
}

function collaborativeScore(attraction: Attraction, history: HistoryTrip[], preferences: TripPreferencesInput) {
  const interests = asStringArray(preferences.interests).map((item) => item.toLowerCase())
  const groupType = String(preferences.groupType || '')
  let similaritySum = 0
  let weighted = 0

  for (const trip of history) {
    const tripInterests = (trip.interests || []).map((item) => item.toLowerCase())
    const overlap = tripInterests.filter((interest) => interests.includes(interest)).length
    const interestSimilarity = interests.length && tripInterests.length
      ? overlap / Math.max(interests.length, tripInterests.length)
      : 0
    const groupSimilarity = trip.groupType && trip.groupType === groupType ? 1 : 0
    const similarity = interestSimilarity * 0.75 + groupSimilarity * 0.25
    if (similarity <= 0) continue

    const sameCity = trip.city === attraction.city ? 1 : 0
    const categoryMatch = (trip.interests || []).some((interest) =>
      attraction.category.toLowerCase().includes(interest.toLowerCase()),
    ) ? 1 : 0

    similaritySum += similarity
    weighted += similarity * (sameCity * 0.5 + categoryMatch * 0.5)
  }

  if (similaritySum === 0) return { score: 0, matches: 0 }
  return { score: weighted / similaritySum, matches: Math.round(similaritySum) }
}

export function rankAttractions(
  context: DataContext,
  preferences: TripPreferencesInput,
  history: HistoryTrip[],
): { ranked: ScoredAttraction[]; collaborativeMatches: number } {
  const interests = asStringArray(preferences.interests)
  const accessibility = String(preferences.accessibility || 'Без ограничений')
  const children = Number(preferences.children || 0)
  const dailyBudget = Number(preferences.dailyBudget || 5000)
  const groupType = String(preferences.groupType || '')
  let collaborativeMatches = 0

  const ugcById = new Map(context.ugc.map((item) => [item.attractionId, item]))
  const rainyDays = context.weather.filter((day) => day.condition === 'rain' || day.condition === 'snow').length
  const rainyShare = context.weather.length ? rainyDays / context.weather.length : 0

  const ranked = context.attractions.map((attraction) => {
    const reasons: string[] = []
    let score = 0

    const interest = interestMatch(attraction, interests)
    score += interest * 35
    if (interest) reasons.push(`совпадает с интересом «${attraction.category}»`)

    const ugc = ugcById.get(attraction.id)
    if (ugc) {
      const ugcScore = (ugc.rating / 5) * 20 + Math.min(1, ugc.reviews / 50000) * 8 + Math.max(0, ugc.sentiment) * 7
      score += ugcScore
      reasons.push(`UGC: ${ugc.rating.toFixed(1)} из 5 (${ugc.reviews} отзывов)`)
    }

    const collaborative = collaborativeScore(attraction, history, preferences)
    if (collaborative.score > 0) {
      score += collaborative.score * 25
      collaborativeMatches = Math.max(collaborativeMatches, collaborative.matches)
      reasons.push('похожие пользователи выбирали этот объект')
    }

    if (rainyShare > 0.3) {
      if (attraction.indoor) {
        score += 12
        reasons.push('в помещении — выручает при осадках')
      } else {
        score -= 8
      }
    }

    if (attraction.ticketPrice === null) {
      score += 0
    } else if (attraction.ticketPrice <= dailyBudget * 0.35) {
      score += 8
      reasons.push('укладывается в дневной бюджет')
    } else if (attraction.ticketPrice > dailyBudget) {
      score -= 25
      reasons.push('дороже дневного бюджета')
    }

    if (accessibility !== 'Без ограничений') {
      if (attraction.accessibility === 'full') score += 10
      else if (attraction.accessibility === 'partial') score += 3
      else if (attraction.accessibility === 'unknown') score += 0
      else score -= 15
    }

    if (children > 0) {
      if (attraction.durationMin <= 120) score += 5
      if (attraction.durationMin > 240) score -= 10
    }

    if (groupType === 'С семьёй' && attraction.category === 'Развлечения') score += 5
    if (groupType === 'Вдвоём' && (attraction.category === 'Гастрономия' || attraction.category === 'Природа')) score += 4

    for (const event of context.events) {
      if (event.category === attraction.category) {
        score += 6
        reasons.push(`на даты поездки проходит «${event.title}»`)
        break
      }
    }

    return { attraction, score, reasons }
  })

  ranked.sort((a, b) => b.score - a.score)
  return { ranked, collaborativeMatches }
}

function nextTime(cursorMinutes: number) {
  const hours = Math.floor(cursorMinutes / 60) % 24
  const minutes = cursorMinutes % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

export function planDays(
  ranked: ScoredAttraction[],
  context: DataContext,
  preferences: TripPreferencesInput,
): PlannedDay[] {
  const pace = String(preferences.pace || 'Сбалансированно')
  const perDay = PACE_LIMITS[pace] ?? 5
  const pool = ranked.filter((item) => item.score > 0).map((item) => item.attraction)
  const days: PlannedDay[] = []
  let cursor = 0

  for (let dayIndex = 0; dayIndex < context.days; dayIndex += 1) {
    const weather = context.weather[dayIndex]
    const remainingDays = Math.max(1, context.days - dayIndex)
    const remainingPool = Math.max(0, pool.length - cursor)
    const chunk = Math.min(perDay, Math.max(1, Math.ceil(remainingPool / remainingDays)))
    const selected: Attraction[] = []
    let distanceKm = 0
    let last: Attraction | null = null

    while (selected.length < chunk && cursor < pool.length) {
      const candidate = pool[cursor]
      const leg = last ? haversineKm(last, candidate) : 0
      if (last && leg > 12) {
        cursor += 1
        continue
      }
      selected.push(candidate)
      distanceKm += leg
      last = candidate
      cursor += 1
    }

    if (!selected.length) continue

    let clock = 10 * 60
    const stops = selected.map((attraction) => {
      const arriveBy = nextTime(clock)
      clock += attraction.durationMin + 45
      return {
        attraction,
        arriveBy,
        durationMin: attraction.durationMin,
        ticketPrice: attraction.ticketPrice,
        logiсticNote: attraction.indoor
          ? 'в помещении, можно поставить в дождливый слот'
          : 'на улице, лучше в сухую погоду',
      }
    })

    days.push({
      index: dayIndex + 1,
      date: weather?.date || context.startDate,
      title: dayIndex === 0 ? 'Прибытие и первое знакомство' : dayIndex === context.days - 1 ? 'Свободное утро и отъезд' : 'Основные впечатления',
      theme: selected[0]?.category || 'Прогулка',
      totalMinutes: selected.reduce((sum, item) => sum + item.durationMin, 0),
      distanceKm: Math.round(distanceKm * 10) / 10,
      weatherNote: weather ? `${weather.condition}, ${weather.tempMin}…${weather.tempMax} °C` : 'нет данных о погоде',
      stops,
    })
  }

  return days
}

export function pickOffers(
  context: DataContext,
  preferences: TripPreferencesInput,
): { tickets: TransportOffer[]; stays: StayOffer[]; notes: string[] } {
  const notes: string[] = []
  const groupType = String(preferences.groupType || '')
  const children = Number(preferences.children || 0)
  const dailyBudget = Number(preferences.dailyBudget || 5000)
  const nights = Math.max(1, context.days - 1)
  const budgetForStays = dailyBudget * context.days

  const tickets = [...context.tickets].slice(0, 3)
  if (tickets.some((ticket) => ticket.transferMinutes || ticket.hasTransfers)) {
    notes.push('в подборке есть билет с пересадкой — время и место пересадки уточняйте на сайте партнёра')
  }

  const scoredStays = context.stays
    .map((stay) => {
      let score = 0
      if (groupType === 'С семьёй' && stay.type === 'apartment') score += 10
      if (children > 0 && stay.type === 'hostel') score -= 10
      if (stay.area === 'center') score += 6
      if (stay.pricePerNight !== null) {
        const total = stay.pricePerNight * nights
        if (total <= budgetForStays) score += 10
        else score -= 10
      }
      return { stay, score }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => item.stay)

  if (scoredStays.some((stay) => stay.pricePerNight === null)) {
    notes.push('цены на жильё не подтверждены источником — показаны без суммы')
  }

  return { tickets, stays: scoredStays, notes }
}

export function runMl(
  context: DataContext,
  preferences: TripPreferencesInput,
  history: HistoryTrip[],
): MlResult {
  const { ranked, collaborativeMatches } = rankAttractions(context, preferences, history)
  const days = planDays(ranked, context, preferences)
  const offers = pickOffers(context, preferences)

  const dailyBudget = Number(preferences.dailyBudget || 5000)
  const attractionsCost = days.reduce(
    (sum, day) => sum + day.stops.reduce((acc, stop) => acc + (stop.ticketPrice ?? 0), 0),
    0,
  )
  const foodCost = days.length * FOOD_PER_DAY

  return {
    ranked,
    days,
    tickets: offers.tickets,
    stays: offers.stays,
    contextNotes: [...context.unavailable, ...offers.notes],
    budgetPlan: {
      perDay: dailyBudget,
      attractions: attractionsCost,
      food: foodCost,
      remainder: dailyBudget * context.days - attractionsCost - foodCost,
    },
    collaborativeMatches,
  }
}
