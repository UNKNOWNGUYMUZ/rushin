export type OfferCategory = 'hotel' | 'ticket' | 'excursion'

export type TripPreferences = {
  city: string
  origin: string
  startDate: string
  endDate: string
  adults: number
  children: number
  groupType: string
  interests: string[]
  pace: string
  transportModes: string[]
  walkingDistance: string
  dailyBudget: number
  wishes: string
  accessibility: string
}

export type OfferSelections = Record<OfferCategory, string | null>

export type FavoriteItem = {
  category: OfferCategory | 'place'
  title: string
}

export type SavedTrip = {
  id: string
  createdAt: string
  preferences: TripPreferences
  selections: OfferSelections
  generatedRoute?: GeneratedRoute
}

export type GeneratedRoute = {
  mode: 'demo' | 'ai'
  summary: string
  routeTitle?: string
  routeSubtitle?: string
  days: Array<{
    index: number
    title: string
    dateLabel?: string
    weekdayLabel?: string
    theme?: string
    paceLabel?: string
    distanceLabel?: string
    transportLabel?: string
    stops: Array<{
      time: string
      title: string
      duration: string
      description: string
      transfer: string
    }> | string[]
  }>
  bookings?: {
    hotel: string | null
    ticket: string | null
    excursion: string | null
  }
  recommendations?: Array<{
    level: 'info' | 'warning' | 'critical'
    title: string
    text: string
  }>
  transfers?: Array<{
    ticketId: string
    ticketTitle: string
    transferMinutes: number
    transferHub: string
    routeToHub: string
    whatToDo: string
    places: string
  }>
  budget?: {
    total: number
    tickets: number | null
    stays: number | null
    attractions: number
    food: number
    note: string
  }
}

export type AppState = {
  preferences: TripPreferences
  selections: OfferSelections
  favorites: FavoriteItem[]
  trips: SavedTrip[]
  activeTripId: string | null
}

export const initialTripPreferences: TripPreferences = {
  city: 'Санкт-Петербург',
  origin: 'Москва',
  startDate: '2027-06-12',
  endDate: '2027-06-15',
  adults: 2,
  children: 0,
  groupType: 'Вдвоём',
  interests: ['Архитектура', 'Музеи', 'Гастрономия'],
  pace: 'Сбалансированно',
  transportModes: ['Пешком', 'Метро'],
  walkingDistance: '8',
  dailyBudget: 5000,
  wishes: 'Хотим в Эрмитаж. Начинать день не раньше 10:00.',
  accessibility: 'Без ограничений',
}

export const initialOfferSelections: OfferSelections = {
  hotel: null,
  ticket: null,
  excursion: null,
}

export const initialAppState: AppState = {
  preferences: initialTripPreferences,
  selections: initialOfferSelections,
  favorites: [],
  trips: [],
  activeTripId: null,
}

const storageKey = 'rusin-app-state-v1'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isTripPreferences(value: unknown): value is TripPreferences {
  return (
    isRecord(value) &&
    typeof value.city === 'string' &&
    (value.origin === undefined || typeof value.origin === 'string') &&
    typeof value.startDate === 'string' &&
    typeof value.endDate === 'string' &&
    typeof value.adults === 'number' &&
    typeof value.children === 'number' &&
    typeof value.groupType === 'string' &&
    isStringArray(value.interests) &&
    typeof value.pace === 'string' &&
    isStringArray(value.transportModes) &&
    typeof value.walkingDistance === 'string' &&
    typeof value.dailyBudget === 'number' &&
    typeof value.wishes === 'string' &&
    typeof value.accessibility === 'string'
  )
}

function isOfferSelections(value: unknown): value is OfferSelections {
  return (
    isRecord(value) &&
    (typeof value.hotel === 'string' || value.hotel === null) &&
    (typeof value.ticket === 'string' || value.ticket === null) &&
    (typeof value.excursion === 'string' || value.excursion === null)
  )
}

function isFavoriteItem(value: unknown): value is FavoriteItem {
  return (
    isRecord(value) &&
    (value.category === 'hotel' ||
      value.category === 'ticket' ||
      value.category === 'excursion' ||
      value.category === 'place') &&
    typeof value.title === 'string'
  )
}

function isSavedTrip(value: unknown): value is SavedTrip {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.createdAt === 'string' &&
    isTripPreferences(value.preferences) &&
    isOfferSelections(value.selections)
  )
}

function isAppState(value: unknown): value is AppState {
  return (
    isRecord(value) &&
    isTripPreferences(value.preferences) &&
    isOfferSelections(value.selections) &&
    Array.isArray(value.favorites) &&
    value.favorites.every(isFavoriteItem) &&
    Array.isArray(value.trips) &&
    value.trips.every(isSavedTrip) &&
    (typeof value.activeTripId === 'string' || value.activeTripId === null)
  )
}

export function loadAppState(): AppState {
  const serialized = window.localStorage.getItem(storageKey)
  if (!serialized) return initialAppState

  let parsed: unknown
  try {
    parsed = JSON.parse(serialized)
  } catch (error) {
    console.error('Сохранённые данные Русин повреждены; используется начальное состояние.', error)
    window.localStorage.removeItem(storageKey)
    return initialAppState
  }

  if (!isAppState(parsed)) {
    console.error('Формат сохранённых данных Русин не поддерживается; состояние сброшено.')
    window.localStorage.removeItem(storageKey)
    return initialAppState
  }

  return {
    ...parsed,
    preferences: {
      ...parsed.preferences,
      origin: parsed.preferences.origin || 'Москва',
    },
    trips: parsed.trips.map((trip) => ({
      ...trip,
      preferences: {
        ...trip.preferences,
        origin: trip.preferences.origin || 'Москва',
      },
    })),
  }
}

export function saveAppState(state: AppState): void {
  window.localStorage.setItem(storageKey, JSON.stringify(state))
}
