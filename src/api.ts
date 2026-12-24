import type { AppState, FavoriteItem, GeneratedRoute, SavedTrip, TripPreferences } from './appState'
import type { SmartSearchCatalogItem, SmartSearchResponse } from './smartSearch'

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || ''

let runtimeApiBaseUrl: string | null = null

export async function loadRuntimeConfig(): Promise<void> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}runtime-config.json`, { cache: 'no-store' })
    if (!response.ok) return
    const config = await response.json() as { apiBaseUrl?: string }
    runtimeApiBaseUrl = typeof config.apiBaseUrl === 'string' ? config.apiBaseUrl.replace(/\/$/, '') : null
  } catch {
    runtimeApiBaseUrl = null
  }
}

export function getApiBaseUrl(): string {
  return runtimeApiBaseUrl ?? apiBaseUrl
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ data: T | null; error: string | null }> {
  try {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    })

    if (response.status === 204) return { data: null, error: null }

    const body = await response.json().catch(() => null)
    if (!response.ok) {
      return { data: null, error: body?.error || `Ошибка API: ${response.status}` }
    }
    return { data: body as T, error: null }
  } catch {
    return { data: null, error: 'Backend недоступен. Данные сохранены только на устройстве.' }
  }
}

export async function checkApi(): Promise<boolean> {
  try {
    const response = await fetch(`${getApiBaseUrl()}/api/health`)
    return response.ok
  } catch {
    return false
  }
}

export async function getCurrentUser() {
  return request<{ user: { id: string; email: string } }>('/api/me')
}

export async function register(email: string, password: string) {
  return request<{ user: { id: string; email: string } }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function login(email: string, password: string) {
  return request<{ user: { id: string; email: string } }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function logout() {
  return request<null>('/api/auth/logout', { method: 'POST' })
}

export async function savePreferences(preferences: TripPreferences) {
  return request<null>('/api/preferences', {
    method: 'PUT',
    body: JSON.stringify(preferences),
  })
}

export async function saveFavorite(favorite: FavoriteItem, remove = false) {
  return request<null>('/api/favorites', {
    method: remove ? 'DELETE' : 'PUT',
    body: JSON.stringify(favorite),
  })
}

export async function createTrip(trip: SavedTrip) {
  return request<{ trip: SavedTrip }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify({
      id: trip.id,
      preferences: trip.preferences,
      selections: trip.selections,
      generatedRoute: trip.generatedRoute,
    }),
  })
}

export async function generateItinerary(
  preferences: TripPreferences,
  selections: SavedTrip['selections'],
  query?: string,
) {
  return request<{
    generated: GeneratedRoute
    source: 'yandex' | 'demo'
  }>('/api/ai/generate', {
    method: 'POST',
    body: JSON.stringify({ preferences, selections, query }),
  })
}

export type ServerTicketLeg = {
  trainNumber?: string
  category?: string
  fromStation: string
  toStation: string
  departTime: string
  arriveTime: string
  departDayOffset?: number
  arriveDayOffset?: number
  durationMinutes?: number | null
  pricePerPerson: number | null
  priceSource?: 'partner-api' | 'yandex-rasp' | 'travelpayouts' | 'tutu-prices' | 'unavailable'
}

export type ServerTicket = {
  id: string
  mode: 'plane' | 'train' | 'bus' | 'car' | 'suburban'
  title: string
  fromStation: string
  toStation: string
  departTime: string
  arriveTime: string
  transferMinutes: number | null
  transferHub: string | null
  hasTransfers?: boolean
  durationMinutes?: number | null
  pricePerPerson: number | null
  priceSource: 'partner-api' | 'yandex-rasp' | 'travelpayouts' | 'tutu-prices' | 'unavailable'
  source?: 'tutu-directions' | 'tutu-prices' | 'travelpayouts' | 'fallback'
  link: string
  legs?: ServerTicketLeg[]
  returnLegs?: ServerTicketLeg[]
  returnPricePerPerson?: number | null
  returnTransferMinutes?: number | null
  returnTransferHub?: string | null
  returnHasTransfers?: boolean
  returnTitle?: string
}

export type ServerStay = {
  id: string
  title: string
  type: 'hotel' | 'apartment' | 'hostel' | 'private' | 'other'
  stars: number | null
  area: 'center' | 'suburb' | 'outside' | 'unknown'
  distanceToCenterKm: number | null
  address?: string
  pricePerNight: number | null
  priceSource: 'partner-api' | 'tutu-hotels' | 'unavailable'
  link: string
  dietaryMatches: string[]
  score?: number | null
  image?: string | null
}

export type OffersPayload = {
  tickets: ServerTicket[]
  stays: ServerStay[]
  notes?: string[]
  sources?: Record<string, string>
}

export type HomePlace = {
  id: string
  city: string
  title: string
  shortTitle?: string | null
  category: string
  provider?: string
  sourceUrl?: string
  image?: string | null
  imageAuthor?: string | null
  imageLicense?: string | null
  imageCreditUrl?: string | null
}

export type HomeEvent = {
  id: string
  city: string
  title: string
  category: string
  startDate: string
  endDate: string
  provider?: string
  sourceUrl?: string
}

export async function fetchEvents(city: string) {
  return request<{
    city: string
    events: HomeEvent[]
    sources?: Record<string, string>
  }>(`/api/events?city=${encodeURIComponent(city)}`)
}

export async function requestSmartSearch(payload: {
  query: string
  city: string
  catalog: SmartSearchCatalogItem[]
}) {
  return request<SmartSearchResponse>('/api/ai/search', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export type CatalogEnrichmentItem = {
  id: string
  title: string
  category: string
  city?: string
  description: string
  budget?: string | null
  duration?: string | null
}

export type CatalogEnrichmentResult = {
  id: string
  budget: string
  duration: string
  source?: 'gigachat' | 'fallback' | 'existing'
}

export async function enrichSearchCatalog(payload: {
  city: string
  items: CatalogEnrichmentItem[]
}) {
  return request<{ items: CatalogEnrichmentResult[] }>('/api/search/enrich', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchOffers(preferences: TripPreferences) {
  return request<OffersPayload>('/api/offers', {
    method: 'POST',
    body: JSON.stringify({ preferences }),
  })
}

export async function fetchPlaces(city: string) {
  return request<{
    city: string
    places: HomePlace[]
    sources?: Record<string, string>
    notes?: string[]
  }>(`/api/places?city=${encodeURIComponent(city)}`)
}

export type AdInfo = {
  isAd: boolean
  advertiserName: string
  legalForm?: string
  inn: string
  erid?: string | null
  url?: string | null
}

export type Partner = {
  category: 'hotel' | 'ticket'
  name: string
  url: string
  adInfo?: AdInfo | null
}

export async function getPartners() {
  return request<{ partners: Partner[] }>('/api/partners')
}

export async function trackPartnerClick(
  category: Partner['category'],
  partnerName: string,
  offerTitle: string,
) {
  return request<{ url: string }>('/api/partners/click', {
    method: 'POST',
    body: JSON.stringify({ category, partnerName, offerTitle }),
  })
}

export async function getPartnerSearchUrl(payload: {
  category: 'hotel' | 'ticket'
  city?: string
  startDate?: string
  endDate?: string
  offerTitle?: string
  origin?: string
}) {
  return request<{ url: string }>('/api/partners/search', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function loadServerState() {
  const [preferences, favorites, trips] = await Promise.all([
    request<{ preferences: TripPreferences }>('/api/preferences'),
    request<{ favorites: FavoriteItem[] }>('/api/favorites'),
    request<{ trips: SavedTrip[] }>('/api/trips'),
  ])

  return {
    preferences,
    favorites,
    trips,
  }
}

export function mergeServerState(
  current: AppState,
  preferences: TripPreferences | null,
  favorites: FavoriteItem[] | null,
  trips: SavedTrip[] | null,
): AppState {
  const normalizePreferences = (value: TripPreferences): TripPreferences => ({
    ...value,
    origin: value.origin || current.preferences.origin || 'Москва',
  })
  return {
    ...current,
    preferences: preferences ? normalizePreferences(preferences) : current.preferences,
    favorites: favorites ?? current.favorites,
    trips: trips
      ? trips.map((trip) => ({
        ...trip,
        preferences: normalizePreferences(trip.preferences),
      }))
      : current.trips,
  }
}
