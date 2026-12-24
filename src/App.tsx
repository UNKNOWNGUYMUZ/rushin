import { useEffect, useMemo, useRef, useState, type ComponentType, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Bus,
  ChevronDown,
  Heart,
  Home,
  Map,
  Search,
  Sparkles,
  UserRound,
  UsersRound,
  ClipboardList,
  Compass,
  Building2,
  Utensils,
  LandPlot,
  Theater,
  Moon,
  ShoppingBag,
  Footprints,
  TrainFront,
  CarFront,
  Bike,
  Minus,
  Plus,
  Pencil,
  Check,
  Accessibility,
  Download,
  MapPin,
  CalendarDays,
  X,
  BookOpen,
} from 'lucide-react'
import {
  initialOfferSelections,
  loadAppState,
  saveAppState,
  type AppState,
  type FavoriteItem,
  type OfferCategory,
  type OfferSelections,
  type SavedTrip,
  type TripPreferences,
} from './appState'
import {
  checkApi,
  getCurrentUser,
  loadServerState,
  login,
  logout,
  mergeServerState,
  register,
  saveFavorite,
  savePreferences,
  createTrip,
  generateItinerary,
  fetchOffers,
  fetchPlaces,
  fetchEvents,
  requestSmartSearch,
  enrichSearchCatalog,
  type OffersPayload,
  type ServerTicket,
  type ServerTicketLeg,
  type HomePlace,
  type HomeEvent,
  getPartners,
  getPartnerSearchUrl,
  trackPartnerClick,
  type Partner,
  type AdInfo,
} from './api'
import {
  buildLocalSmartResponse,
  getCatalogSearchTokens,
  matchesCatalogEntry,
  normalizeSearchText,
  type CatalogCategory,
  type CatalogEntry,
  type SmartSearchResponse,
} from './smartSearch'
import { getVkUserInfo, isVkMiniApp, openVkLink, shareVkText, vkHaptic, type VkUser } from './vk'
import { CITY_PHOTOS, CITY_PHOTO_LIST, findCityPhoto, photoCredit } from './photos'

const OFFERS_NOTICE_STORAGE_KEY = 'rusin-offers-notice-accepted-v1'
const COOKIE_NOTICE_STORAGE_KEY = 'rusin-cookie-notice-accepted-v1'
import { placeAttribution, placeDisplayTitle } from './placeUtils'
import './App.css'

type Screen =
  | 'home'
  | 'wizard'
  | 'offers'
  | 'generating'
  | 'itinerary'
  | 'routes'
  | 'favorites'
  | 'profile'
  | 'documentation'

const spbPhoto = CITY_PHOTOS['Санкт-Петербург']
const spb = spbPhoto.src
const HOTEL_PARTNER_URL = 'https://tutu.tpx.lu/nBddwg2B?erid=2Vtzquk5tue'
const SHOWCASE_AD_INFO: AdInfo = {
  isAd: true,
  advertiserName: '«Бронирование гостиниц»',
  legalForm: 'ООО',
  inn: '7703389880',
  erid: '2Vtzquk5tue',
  url: HOTEL_PARTNER_URL,
}

const CITY_OPTIONS = [
  'Москва',
  'Санкт-Петербург',
  'Казань',
  'Сочи',
  'Владивосток',
  'Калининград',
  'Екатеринбург',
  'Новосибирск',
  'Нижний Новгород',
  'Самара',
  'Ростов-на-Дону',
  'Краснодар',
  'Уфа',
  'Иркутск',
  'Мурманск',
]

function cardBackground(image: string) {
  return /^(linear|radial)-gradient\(/.test(image) ? image : `url(${image})`
}

function cityBackground(city: string) {
  const photo = findCityPhoto(city)
  return photo ? `url(${photo.src})` : 'linear-gradient(135deg, #14324f, #4fa3c7)'
}

function cityPhotoCredit(city: string) {
  const photo = findCityPhoto(city)
  return photo ? photoCredit(photo) : undefined
}

function Brand() {
  return <span className="brand"><span>ИИ</span><i>-</i><span>маршрут</span></span>
}

function formatTripDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  const day = date.getDate()
  const month = new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(date).replace('.', '')
  return `${day} ${month}. ${date.getFullYear()}`
}

function formatTripRange(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00`)
  const end = new Date(`${endDate}T00:00:00`)
  const startMonth = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(start)
  const endMonth = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(end)
  const year = new Intl.DateTimeFormat('ru-RU', { year: 'numeric' }).format(end)

  if (startMonth === endMonth && start.getFullYear() === end.getFullYear()) {
    const endWithMonth = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
    }).format(end)
    return `${start.getDate()}–${endWithMonth} ${year}`
  }

  return `${formatTripDate(startDate)} – ${formatTripDate(endDate)}`
}

function formatTripDateAtOffset(startDate: string, dayOffset: number) {
  const date = new Date(`${startDate}T00:00:00`)
  date.setDate(date.getDate() + dayOffset)
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(date)
}

function getTripDayCount(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00`).getTime()
  const end = new Date(`${endDate}T00:00:00`).getTime()
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1)
}

function formatDayCount(count: number) {
  const remainder100 = count % 100
  const remainder10 = count % 10
  if (remainder100 >= 11 && remainder100 <= 14) return `${count} дней`
  if (remainder10 === 1) return `${count} день`
  if (remainder10 >= 2 && remainder10 <= 4) return `${count} дня`
  return `${count} дней`
}

function formatNightCount(count: number) {
  const remainder100 = count % 100
  const remainder10 = count % 10
  if (remainder100 >= 11 && remainder100 <= 14) return `${count} ночей`
  if (remainder10 === 1) return `${count} ночь`
  if (remainder10 >= 2 && remainder10 <= 4) return `${count} ночи`
  return `${count} ночей`
}

function formatRubles(amount: number) {
  return `${new Intl.NumberFormat('ru-RU').format(amount)} ₽`
}

function formatDurationShort(minutes: number | null | undefined) {
  if (!minutes || minutes <= 0) return ''
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours && rest) return `${hours} ч ${rest} м`
  if (hours) return `${hours} ч`
  return `${rest} м`
}


function formatGuestCount(adults: number, children: number) {
  const people = adults + children
  const adultLabel = adults === 1 ? 'взрослый' : 'взрослых'
  const childrenLabel = children
    ? `, ${children} ${children === 1 ? 'ребёнок' : children < 5 ? 'ребёнка' : 'детей'}`
    : ''
  return `${adults} ${adultLabel}${childrenLabel} · всего ${people}`
}

function BottomNav({
  active,
  onChange,
}: {
  active: Screen
  onChange: (screen: Screen) => void
}) {
  const items: { id: Screen; label: string; icon: typeof Home; iconSize: number }[] = [
    { id: 'home', label: 'Главная', icon: Home, iconSize: 19 },
    { id: 'wizard', label: 'Планер', icon: ClipboardList, iconSize: 19 },
    { id: 'routes', label: 'Маршруты', icon: Map, iconSize: 21 },
    { id: 'favorites', label: 'Избранное', icon: Heart, iconSize: 21 },
    { id: 'profile', label: 'Профиль', icon: UserRound, iconSize: 19 },
  ]

  return (
    <nav className="bottom-nav" aria-label="Основная навигация">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <button
            key={item.id}
            className={active === item.id ? 'nav-item active' : 'nav-item'}
            onClick={() => {
              void vkHaptic('light')
              onChange(item.id)
            }}
            type="button"
          >
            <Icon size={item.iconSize} strokeWidth={2} />
            <span>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

const HOME_FILTERS: CatalogCategory[] = ['Все', 'Города', 'События', 'Достопримечательности', 'Локации', 'Билеты']

type RecommendationItem = {
  title: string
  description: string
  category: string
  filter: 'Города' | 'Достопримечательности'
  image: string
  tags: string[]
  budget?: string | null
  duration?: string | null
}

const RECOMMENDATIONS: RecommendationItem[] = [
  {
    title: 'Владивосток',
    description: 'Русский мост и остров Русский',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Владивосток'].src,
    tags: ['владивосток', 'приморье', 'русский мост', 'остров русский', 'море', 'город'],
    budget: null,
    duration: null,
  },
  {
    title: 'Байкал',
    description: 'Одно из главных природных сокровищ Земли',
    category: 'Природа',
    filter: 'Достопримечательности',
    image: CITY_PHOTOS['Байкал'].src,
    tags: ['байкал', 'озеро', 'природа', 'сибирь', 'достопримечательность'],
    budget: null,
    duration: null,
  },
  {
    title: 'Санкт-Петербург',
    description: 'Северная столица и разводные мосты',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Санкт-Петербург'].src,
    tags: ['санкт-петербург', 'спб', 'питер', 'мосты', 'разводные мосты', 'белые ночи', 'эрмитаж', 'архитектура'],
    budget: 'Бюджет ~12.000₽',
    duration: '3–5 дней',
  },
  {
    title: 'Казань',
    description: 'Кремль, Кул-Шариф и набережная',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Казань'].src,
    tags: ['казань', 'кремль', 'кул-шариф', 'мечеть', 'татарстан', 'набережная'],
    budget: null,
    duration: null,
  },
  {
    title: 'Сочи',
    description: 'Море, горы и субтропики',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Сочи'].src,
    tags: ['сочи', 'море', 'горы', 'курорт', 'субтропики', 'отдых'],
    budget: null,
    duration: null,
  },
  {
    title: 'Калининград',
    description: 'Балтика, кирхи и Куршская коса',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Калининград'].src,
    tags: ['калининград', 'балтика', 'кирха', 'куршская коса', 'янтарь', 'море'],
    budget: null,
    duration: null,
  },
  {
    title: 'Москва',
    description: 'Кремль, музеи и парки',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Москва'].src,
    tags: ['москва', 'кремль', 'музеи', 'парки', 'столица'],
    budget: null,
    duration: null,
  },
  {
    title: 'Екатеринбург',
    description: 'Граница Европы и Азии',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Екатеринбург'].src,
    tags: ['екатеринбург', 'урал', 'европа', 'азия'],
    budget: null,
    duration: null,
  },
  {
    title: 'Мурманск',
    description: 'Северное сияние и Арктика',
    category: 'Природа',
    filter: 'Достопримечательности',
    image: CITY_PHOTOS['Мурманск'].src,
    tags: ['мурманск', 'северное сияние', 'арктика', 'север', 'природа'],
    budget: null,
    duration: null,
  },
  {
    title: 'Иркутск',
    description: 'Ворота на Байкал и исторический центр',
    category: 'Город',
    filter: 'Города',
    image: CITY_PHOTOS['Иркутск'].src,
    tags: ['иркутск', 'байкал', 'сибирь', 'исторический центр'],
    budget: null,
    duration: null,
  },
]

function placeCatalogCategory(category: string): 'Достопримечательности' | 'Локации' {
  return /парк|сад|набереж|природ|площад|улиц|район|сквер|тропа|локац/i.test(category)
    ? 'Локации'
    : 'Достопримечательности'
}

function formatEventDates(startDate: string, endDate: string) {
  if (!startDate) return ''
  if (!endDate || endDate === startDate) return formatTripDate(startDate)
  return `${formatTripDate(startDate)} — ${formatTripDate(endDate)}`
}

const CITY_SEARCH_FALLBACK_META: Record<string, { budget: string; duration: string }> = {
  'Санкт-Петербург': { budget: 'Бюджет ~12.000₽', duration: '3–5 дней' },
  'Москва': { budget: 'Бюджет ~18.000₽', duration: '3–4 дня' },
  'Казань': { budget: 'Бюджет ~15.000₽', duration: '2–3 дня' },
  'Сочи': { budget: 'Бюджет ~22.000₽', duration: '4–5 дней' },
  'Владивосток': { budget: 'Бюджет ~20.000₽', duration: '3–4 дня' },
  'Калининград': { budget: 'Бюджет ~14.000₽', duration: '2–3 дня' },
}

function fallbackCatalogMeta(entry: CatalogEntry) {
  if (entry.budget && entry.duration) {
    return { budget: entry.budget, duration: entry.duration }
  }
  if (entry.kind === 'city') {
    const known = CITY_SEARCH_FALLBACK_META[entry.title] || CITY_SEARCH_FALLBACK_META[entry.city ?? '']
    return {
      budget: entry.budget || known?.budget || 'Бюджет ~15.000₽',
      duration: entry.duration || known?.duration || '3–4 дня',
    }
  }
  if (entry.kind === 'event') {
    return {
      budget: entry.budget || 'Бюджет уточняется',
      duration: entry.duration || '1–2 часа',
    }
  }
  const free = /парк|сад|набереж|улиц|площад|сквер|тропа|природ|бесплат/i.test(
    `${entry.title} ${entry.category} ${entry.description}`,
  )
  return {
    budget: entry.budget || (free ? 'Бесплатно' : 'Бюджет ~500₽'),
    duration: entry.duration || '1–2 часа',
  }
}

function HomePage({
  onStart,
  favorites,
  onToggleFavorite,
  selectedCity,
  onCityChange,
  onSmartSearch,
  vkUser,
}: {
  onStart: () => void
  favorites: FavoriteItem[]
  onToggleFavorite: (category: 'place', title: string) => void
  selectedCity: string
  onCityChange: (city: string) => void
  onSmartSearch: (query: string, catalog: CatalogEntry[]) => Promise<SmartSearchResponse>
  vkUser: VkUser | null
}) {
  const [activeCategory, setActiveCategory] = useState<CatalogCategory>('Все')
  const [isRecommendationsExpanded, setIsRecommendationsExpanded] = useState(false)
  const [isPlacesExpanded, setIsPlacesExpanded] = useState(false)
  const [isCityPickerOpen, setIsCityPickerOpen] = useState(false)
  const [citySearch, setCitySearch] = useState('')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [aiMode, setAiMode] = useState(false)
  const [smartResponse, setSmartResponse] = useState<SmartSearchResponse | null>(null)
  const [smartLoading, setSmartLoading] = useState(false)
  const [enrichmentMeta, setEnrichmentMeta] = useState<Record<string, { budget: string; duration: string }>>({})
  const [places, setPlaces] = useState<HomePlace[]>([])
  const [placesLoading, setPlacesLoading] = useState(false)
  const [placesSource, setPlacesSource] = useState('')
  const [events, setEvents] = useState<HomeEvent[]>([])
  const [eventsLoading, setEventsLoading] = useState(false)
  const [eventsSource, setEventsSource] = useState('')
  const [selectedPlace, setSelectedPlace] = useState<HomePlace | null>(null)
  const [failedPlaceImages, setFailedPlaceImages] = useState<Record<string, boolean>>({})
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const cityPickerRef = useRef<HTMLDivElement | null>(null)
  const cityTriggerRef = useRef<HTMLButtonElement | null>(null)
  const citySearchInputRef = useRef<HTMLInputElement | null>(null)
  const cities = CITY_OPTIONS
  const isPlaceFavorite = (title: string) =>
    favorites.some((favorite) => favorite.category === 'place' && favorite.title === title)

  const closeCityPicker = () => {
    setIsCityPickerOpen(false)
    setCitySearch('')
  }

  const normalizedCitySearch = normalizeSearchText(citySearch)
  const filteredCities = normalizedCitySearch
    ? cities.filter((city) => normalizeSearchText(city).includes(normalizedCitySearch))
    : cities

  useEffect(() => {
    if (!isCityPickerOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (cityPickerRef.current?.contains(target) || cityTriggerRef.current?.contains(target)) return
      setIsCityPickerOpen(false)
      setCitySearch('')
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCityPickerOpen(false)
        setCitySearch('')
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isCityPickerOpen])

  useEffect(() => {
    let active = true
    setPlacesLoading(true)
    setPlacesSource('')
    fetchPlaces(selectedCity).then(({ data }) => {
      if (!active) return
      const list = data?.places ?? []
      setPlaces(list)
      setPlacesSource(
        data?.sources
          ? Array.from(new Set(Object.values(data.sources).filter((item): item is string => Boolean(item)))).join(', ')
          : '',
      )
      setPlacesLoading(false)
    })
    return () => {
      active = false
    }
  }, [selectedCity])

  useEffect(() => {
    let active = true
    setEventsLoading(true)
    setEventsSource('')
    fetchEvents(selectedCity).then(({ data }) => {
      if (!active) return
      setEvents(data?.events ?? [])
      setEventsSource(
        data?.sources
          ? Array.from(new Set(Object.values(data.sources).filter((item): item is string => Boolean(item)))).join(', ')
          : '',
      )
      setEventsLoading(false)
    })
    return () => {
      active = false
    }
  }, [selectedCity])

  useEffect(() => {
    setSelectedPlace(null)
    setFailedPlaceImages({})
  }, [selectedCity])

  const placeImage = (place: HomePlace) => (
    place.image && !failedPlaceImages[place.id] ? place.image : null
  )

  const catalog = useMemo<CatalogEntry[]>(() => {
    const cityEntries: CatalogEntry[] = CITY_OPTIONS.map((city) => {
      const recommendation = RECOMMENDATIONS.find((item) => item.title === city && item.filter === 'Города')
      return {
        id: `city-${city}`,
        title: city,
        category: 'Города',
        description: recommendation?.description || 'Город доступен для планирования маршрута в приложении.',
        city,
        tags: recommendation?.tags || [city, 'город'],
        budget: recommendation?.budget ?? null,
        duration: recommendation?.duration ?? null,
        image: recommendation?.image,
        kind: 'city',
      }
    })
    const attractionEntries: CatalogEntry[] = RECOMMENDATIONS
      .filter((item) => item.filter === 'Достопримечательности')
      .map((item) => ({
        id: `attraction-${item.title}`,
        title: item.title,
        category: 'Достопримечательности',
        description: item.description,
        city: item.title === 'Байкал' ? 'Иркутск' : undefined,
        tags: item.tags,
        budget: item.budget ?? null,
        duration: item.duration ?? null,
        image: item.image,
        kind: 'attraction',
      }))
    const placeEntries: CatalogEntry[] = places.map((place) => ({
      id: `place-${place.id}`,
      title: place.title,
      category: placeCatalogCategory(place.category),
      description: `${place.category} · ${selectedCity}`,
      city: selectedCity,
      tags: [place.title, place.category, selectedCity, 'место', 'локация'],
      budget: null,
      duration: null,
      kind: 'place',
    }))
    const eventEntries: CatalogEntry[] = events.map((event) => ({
      id: `event-${event.id}`,
      title: event.title,
      category: 'События',
      description: `${event.category} · ${formatEventDates(event.startDate, event.endDate)}`,
      city: selectedCity,
      tags: [event.title, event.category, selectedCity, 'событие', 'мероприятие'],
      budget: null,
      duration: null,
      kind: 'event',
    }))
    return [...cityEntries, ...attractionEntries, ...placeEntries, ...eventEntries]
  }, [places, events, selectedCity])

  const searchTokens = useMemo(() => getCatalogSearchTokens(searchQuery), [searchQuery])
  const isCatalogSearch = !aiMode && searchQuery.trim().length > 0
  const catalogMatches = useMemo(() => catalog.filter((entry) =>
    (activeCategory === 'Все' || entry.category === activeCategory) &&
    matchesCatalogEntry(entry, searchTokens),
  ), [catalog, activeCategory, searchTokens])

  useEffect(() => {
    if (!isCatalogSearch || catalogMatches.length === 0) return
    const pendingItems = catalogMatches.filter((entry) => !entry.budget || !entry.duration)
    if (pendingItems.length === 0) return
    let active = true
    const timer = window.setTimeout(() => {
      void enrichSearchCatalog({
        city: selectedCity,
        items: pendingItems.map((entry) => ({
          id: entry.id,
          title: entry.title,
          category: entry.category,
          city: entry.city,
          description: entry.description,
          budget: entry.budget ?? null,
          duration: entry.duration ?? null,
        })),
      }).then(({ data }) => {
        if (!active || !data?.items?.length) return
        setEnrichmentMeta((current) => {
          const next = { ...current }
          for (const item of data.items) {
            if (item.id && item.budget && item.duration) {
              next[item.id] = { budget: item.budget, duration: item.duration }
            }
          }
          return next
        })
      })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [isCatalogSearch, catalogMatches, selectedCity])

  const recommendations = RECOMMENDATIONS.filter((item) => activeCategory === 'Все' || item.filter === activeCategory)
  const visiblePlaces = places.filter((place) =>
    activeCategory === 'Все' || placeCatalogCategory(place.category) === activeCategory,
  )
  const placesToShow = isPlacesExpanded ? visiblePlaces : visiblePlaces.slice(0, 10)
  const showHero = activeCategory === 'Все' || activeCategory === 'Города'
  const showRecommendations = activeCategory === 'Все' || activeCategory === 'Города' || activeCategory === 'Достопримечательности'
  const showPlaces = activeCategory === 'Все' || activeCategory === 'Достопримечательности' || activeCategory === 'Локации'
  const showEvents = activeCategory === 'Все' || activeCategory === 'События'

  useEffect(() => {
    setIsRecommendationsExpanded(false)
    setIsPlacesExpanded(false)
  }, [activeCategory, selectedCity])

  const submitSearch = async () => {
    const query = searchQuery.trim()
    if (!aiMode) {
      if (!query) return
      return
    }
    if (!query) return
    setSmartLoading(true)
    setSmartResponse(null)
    try {
      const response = await onSmartSearch(query, catalog)
      setSmartResponse(response)
    } finally {
      setSmartLoading(false)
    }
  }

  const openCatalogEntry = (entry: CatalogEntry) => {
    const targetCity = entry.kind === 'city'
      ? entry.title
      : entry.city && CITY_OPTIONS.includes(entry.city)
        ? entry.city
        : null
    if (targetCity && targetCity !== selectedCity) onCityChange(targetCity)
    onStart()
  }

  const catalogMetaLine = (entry: CatalogEntry) => {
    const fallback = fallbackCatalogMeta(entry)
    const enriched = enrichmentMeta[entry.id]
    const budget = entry.budget || enriched?.budget || fallback.budget
    const duration = entry.duration || enriched?.duration || fallback.duration
    return `${budget} · ${duration}`
  }

  return (
    <main className="page home-page">
      <header className="home-header">
        <span className="location-dot">
          {vkUser?.photo200
            ? <img src={vkUser.photo200} alt="" />
            : <UserRound size={20} />}
        </span>
        <button
          ref={cityTriggerRef}
          className={isCityPickerOpen ? 'location open' : 'location'}
          type="button"
          onClick={() => {
            if (isCityPickerOpen) closeCityPicker()
            else {
              setIsCityPickerOpen(true)
              setNotificationsOpen(false)
            }
          }}
          aria-expanded={isCityPickerOpen}
          aria-controls="city-picker"
          aria-haspopup="dialog"
        >
          <span className="location-copy">
            <small>Моё местоположение</small>
            <b>{selectedCity}</b>
          </span>
          <ChevronDown className="location-arrow" size={15} aria-hidden="true" />
        </button>
        <button
          className="icon-button bell-button"
          type="button"
          aria-label="Уведомления"
          onClick={() => {
            setNotificationsOpen((open) => !open)
            closeCityPicker()
          }}
        >
          <Bell size={21} />
        </button>
      </header>

      {isCityPickerOpen && (
        <div className="city-picker" id="city-picker" ref={cityPickerRef} role="dialog" aria-label="Выбор города">
          <div className="city-picker-head">
            <strong>Выберите город</strong>
            <button
              className="city-picker-close"
              type="button"
              onClick={closeCityPicker}
              aria-label="Закрыть выбор города"
            >
              <X size={16} />
            </button>
          </div>
          <label className="city-search">
            <Search className="search-icon" size={19} aria-hidden="true" />
            <input
              ref={citySearchInputRef}
              type="search"
              value={citySearch}
              onChange={(event) => setCitySearch(event.target.value)}
              placeholder="Поиск города..."
              aria-label="Поиск города"
              autoComplete="off"
            />
          </label>
          <div className="city-picker-list" role="listbox" aria-label="Список городов">
            {filteredCities.length > 0 ? (
              filteredCities.map((city) => (
                <button
                  key={city}
                  type="button"
                  role="option"
                  aria-selected={selectedCity === city}
                  className={selectedCity === city ? 'active' : ''}
                  onClick={() => {
                    onCityChange(city)
                    closeCityPicker()
                  }}
                >
                  <MapPin size={13} aria-hidden="true" />
                  <span>{city}</span>
                  {selectedCity === city && <Check size={12} aria-hidden="true" />}
                </button>
              ))
            ) : (
              <div className="city-picker-empty" role="status">Город не найден</div>
            )}
          </div>
        </div>
      )}

      {notificationsOpen && (
        <div className="notifications-popover" role="dialog" aria-label="Уведомления">
          <strong>Уведомлений пока нет</strong>
          <span>Здесь появятся новые маршруты и партнёрские предложения.</span>
        </div>
      )}

      <h1 className="home-title">Выбери с чего начнется <br /><span>твой маршрут</span></h1>

      <form
        className={aiMode ? 'search-row ai-mode' : 'search-row'}
        onSubmit={(event) => {
          event.preventDefault()
          void submitSearch()
        }}
      >
        <Search className="search-icon" size={19} aria-hidden="true" />
        <input
          ref={searchInputRef}
          value={searchQuery}
          onChange={(event) => {
            const value = event.target.value
            setSearchQuery(value)
            if (aiMode && value.trim() === '') {
              setAiMode(false)
              setSmartResponse(null)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void submitSearch()
            }
          }}
          placeholder={aiMode ? 'Спросите Русин AI о путешествии...' : 'Поиск городов, мест, билетов'}
          aria-label={aiMode ? 'Запрос к Русин AI' : 'Поиск по каталогу'}
        />
        <button
          className={aiMode ? 'smart-search-submit active' : 'smart-search-submit'}
          type="button"
          aria-pressed={aiMode}
          aria-label={aiMode ? 'Выключить режим Русин AI' : 'Включить режим Русин AI'}
          onClick={() => {
            setAiMode((current) => !current)
            setSmartResponse(null)
            searchInputRef.current?.focus()
          }}
        >
          <b>{smartLoading ? '...' : 'Русин AI'}</b>
        </button>
      </form>

      {aiMode && smartLoading && (
        <div className="smart-search-result" role="status" aria-live="polite">
          <Sparkles size={17} />
          <p>Русин AI подбирает ответ…</p>
        </div>
      )}

      {smartResponse && (
        <section className="smart-search-result smart-search-card" role="status" aria-live="polite">
          <div className="smart-result-head">
            <Sparkles size={17} />
            <strong>{smartResponse.title}</strong>
          </div>
          <p>{smartResponse.summary}</p>
          {smartResponse.variants.length > 0 && (
            <div className="smart-result-variants">
              {smartResponse.variants.map((variant, index) => (
                <button
                  className="smart-result-variant"
                  type="button"
                  key={`${variant.title}-${index}`}
                  onClick={() => {
                    setSearchQuery(variant.title)
                    setAiMode(false)
                    setSmartResponse(null)
                    searchInputRef.current?.focus()
                  }}
                >
                  {variant.category && <span>{variant.category}</span>}
                  <strong>{variant.title}</strong>
                  {variant.description && <small>{variant.description}</small>}
                </button>
              ))}
            </div>
          )}
          {(smartResponse.budget || smartResponse.duration) && (
            <div className="smart-result-meta">
              {smartResponse.duration && <span>{smartResponse.duration}</span>}
              {smartResponse.budget && <span>{smartResponse.budget}</span>}
            </div>
          )}
          {smartResponse.canPlan && (
            <button className="smart-plan-button" type="button" onClick={onStart}>
              Перейти к планированию <ArrowRight size={12} />
            </button>
          )}
        </section>
      )}

      <div className="chips">
        {HOME_FILTERS.map((category) => (
          <button
            key={category}
            className={activeCategory === category ? 'chip active' : 'chip'}
            type="button"
            onClick={() => setActiveCategory(category)}
          >
            {category}
          </button>
        ))}
      </div>

      {isCatalogSearch ? (
        <section className="catalog-search-results" aria-label="Результаты поиска по каталогу">
          {catalogMatches.length > 0 ? (
            <>
              <div className="catalog-results-heading">
                <h2>Результаты поиска</h2>
                <span>{catalogMatches.length}</span>
              </div>
              <div className="catalog-result-list">
                {catalogMatches.map((entry) => (
                  <button
                    className="catalog-result-card"
                    type="button"
                    key={entry.id}
                    onClick={() => openCatalogEntry(entry)}
                  >
                    <span>{entry.category}</span>
                    <strong>{entry.title}</strong>
                    <small>{entry.description}</small>
                    <em className="catalog-result-meta">{catalogMetaLine(entry)}</em>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="catalog-empty" role="status">
              К сожалению, по вашему запросу {searchQuery.trim()} нет информации в каталоге приложения. Попробуйте изменить запрос, выбрать другую категорию или воспользуйтесь кнопкой “Русин AI” для расширенного поиска.
            </div>
          )}
        </section>
      ) : (
        <>
          {showHero && (
            <article className="hero-card" style={{ backgroundImage: `url(${spb})` }} title={photoCredit(spbPhoto)}>
              <button className="hero-open" type="button" aria-label="Составить маршрут: Санкт-Петербург" onClick={onStart} />
              <span className="glass-tag">Архитектура</span>
              <button
                className="heart-float"
                type="button"
                aria-label={isPlaceFavorite('Санкт-Петербург') ? 'Убрать из избранного' : 'В избранное'}
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleFavorite('place', 'Санкт-Петербург')
                }}
              >
                <Heart size={14} fill={isPlaceFavorite('Санкт-Петербург') ? 'currentColor' : 'none'} />
              </button>
              <div className="hero-copy">
                <small>СЕВЕРНАЯ СТОЛИЦА РОССИИ</small>
                <strong><span>Санкт</span><i>-</i><span>Петербург</span></strong>
                <div className="hero-meta">
                  <span className="hero-pill">Бюджет ~12.000₽</span>
                  <span className="hero-pill"><CalendarDays size={10} />3-5 дней</span>
                </div>
              </div>
            </article>
          )}

          {showRecommendations && (
            <>
              <div className="section-heading">
                <h2>Рекомендации Русин</h2>
                <button
                  type="button"
                  className={isRecommendationsExpanded ? 'section-toggle active' : 'section-toggle'}
                  aria-expanded={isRecommendationsExpanded}
                  disabled={recommendations.length === 0}
                  onClick={() => setIsRecommendationsExpanded((value) => !value)}
                >
                  {isRecommendationsExpanded ? 'Свернуть' : 'Всё'} <ArrowRight size={12} />
                </button>
              </div>
              <div className={isRecommendationsExpanded ? 'recommendations-shell expanded' : 'recommendations-shell'}>
                <div className={`recommendations${isRecommendationsExpanded ? ' expanded' : ''}${recommendations.length === 0 ? ' empty' : ''}`}>
                  {recommendations.map((item) => (
                    <article className="recommendation" key={item.title} style={{ backgroundImage: cardBackground(item.image) }} title={photoCredit(CITY_PHOTOS[item.title])}>
                      <button className="recommendation-open" type="button" aria-label={`Составить маршрут: ${item.title}`} onClick={onStart} />
                      <span className="glass-tag">{item.category}</span>
                      <button
                        className="recommend-heart"
                        type="button"
                        aria-label={isPlaceFavorite(item.title) ? `Убрать ${item.title} из избранного` : `Добавить ${item.title} в избранное`}
                        onClick={() => onToggleFavorite('place', item.title)}
                      >
                        <Heart size={12} fill={isPlaceFavorite(item.title) ? 'currentColor' : 'none'} />
                      </button>
                      <div><strong>{item.title}</strong><small>{item.description}</small></div>
                    </article>
                  ))}
                  {recommendations.length === 0 && (
                    <div className="recommendation-empty">Пока нет рекомендаций в этой категории</div>
                  )}
                </div>
              </div>
            </>
          )}

          {showPlaces && (
            <>
              <div className="section-heading">
                <h2>{activeCategory === 'Локации' ? 'Локации' : 'Места'} · {selectedCity}</h2>
                <button
                  type="button"
                  className={isPlacesExpanded ? 'section-toggle active' : 'section-toggle'}
                  aria-expanded={isPlacesExpanded}
                  disabled={visiblePlaces.length === 0}
                  onClick={() => setIsPlacesExpanded((value) => !value)}
                >
                  {isPlacesExpanded ? 'Свернуть' : 'Всё'} <ArrowRight size={12} />
                </button>
              </div>
              {placesSource && <small className="section-sources">Источники: {placesSource}</small>}
              <div className={isPlacesExpanded ? 'places-scroll expanded' : 'places-scroll'}>
                <div className={`places-grid scrollable${isPlacesExpanded ? ' expanded' : ''}${placesToShow.length === 0 ? ' empty' : ''}`}>
                  {placesToShow.map((place) => {
                    const shortTitle = placeDisplayTitle(place)
                    const imageUrl = placeImage(place)
                    return (
                      <button
                        className={imageUrl ? 'place-card has-image' : 'place-card'}
                        type="button"
                        key={place.id}
                        onClick={() => setSelectedPlace(place)}
                        aria-label={`Открыть карточку места: ${shortTitle}`}
                        title={imageUrl ? placeAttribution(place) : shortTitle}
                      >
                        <span
                          className={imageUrl ? 'place-card-media' : 'place-card-media placeholder'}
                          aria-hidden="true"
                        >
                          {imageUrl ? (
                            <img
                              src={imageUrl}
                              alt=""
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() => setFailedPlaceImages((current) => ({ ...current, [place.id]: true }))}
                            />
                          ) : (
                            <span className="place-card-placeholder">
                              <MapPin size={20} />
                              <small>РУСИН</small>
                            </span>
                          )}
                        </span>
                        <span className="place-card-body">
                          <span className="place-card-category">{place.category}</span>
                          <strong>{shortTitle}</strong>
                        </span>
                      </button>
                    )
                  })}
                  {placesLoading && visiblePlaces.length === 0 && (
                    <div className="recommendation-empty">Загружаем места…</div>
                  )}
                  {!placesLoading && visiblePlaces.length === 0 && (
                    <div className="recommendation-empty">
                      {activeCategory === 'Все' ? 'Для этого города места пока не загружены' : 'В этой категории мест пока нет'}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {showEvents && (
            <>
              <div className="section-heading">
                <h2>События · {selectedCity}</h2>
                <button type="button" onClick={onStart}>Маршрут <ArrowRight size={12} /></button>
              </div>
              {eventsSource && <small className="section-sources">Источники: {eventsSource}</small>}
              <div className="places-grid">
                {events.map((event) => (
                  <button className="place-card event-card" type="button" key={event.id} onClick={onStart}>
                    <span className="place-card-body">
                      <span className="place-card-category">{event.category}</span>
                      <strong>{event.title}</strong>
                      <small className="event-dates">{formatEventDates(event.startDate, event.endDate)}</small>
                    </span>
                  </button>
                ))}
                {eventsLoading && events.length === 0 && (
                  <div className="recommendation-empty">Загружаем события…</div>
                )}
                {!eventsLoading && events.length === 0 && (
                  <div className="recommendation-empty">События для этого города пока не загружены</div>
                )}
              </div>
            </>
          )}

          {activeCategory === 'Билеты' && (
            <div className="recommendation-empty tickets-empty">
              Билеты подбираются на экране предложений после выбора города, дат и состава компании.
            </div>
          )}
        </>
      )}

      {selectedPlace && (() => {
        const detailImage = placeImage(selectedPlace)
        return (
          <div className="place-detail-backdrop" role="presentation" onClick={() => setSelectedPlace(null)}>
            <section
              className="place-detail"
              role="dialog"
              aria-modal="true"
              aria-label={`Место: ${selectedPlace.title}`}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                className="place-detail-close"
                type="button"
                onClick={() => setSelectedPlace(null)}
                aria-label="Закрыть карточку места"
              >
                <X size={18} />
              </button>
              <div
                className={detailImage ? 'place-detail-media' : 'place-detail-media placeholder'}
                aria-hidden="true"
              >
                {detailImage ? (
                  <img
                    src={detailImage}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setFailedPlaceImages((current) => ({ ...current, [selectedPlace.id]: true }))}
                  />
                ) : (
                  <span className="place-card-placeholder">
                    <MapPin size={26} />
                    <small>РУСИН</small>
                  </span>
                )}
              </div>
              <span className="place-card-category">{selectedPlace.category} · {selectedPlace.city}</span>
              <h2>{selectedPlace.title}</h2>
              {detailImage && (
                <p className="place-detail-credit">
                  {placeAttribution(selectedPlace)}
                  {selectedPlace.imageCreditUrl && (
                    <>
                      {' · '}
                      <a href={selectedPlace.imageCreditUrl} target="_blank" rel="noopener noreferrer">
                        Wikimedia Commons
                      </a>
                    </>
                  )}
                </p>
              )}
              {selectedPlace.sourceUrl && (
                <a className="place-detail-source" href={selectedPlace.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Источник данных о месте
                </a>
              )}
              <button
                className="place-detail-action"
                type="button"
                onClick={() => {
                  setSelectedPlace(null)
                  onStart()
                }}
              >
                Составить маршрут <ArrowRight size={12} />
              </button>
            </section>
          </div>
        )
      })()}
    </main>
  )
}

const interestItems = [
  { name: 'Архитектура', note: 'Дворцы и дворы', icon: Building2 },
  { name: 'Музеи', note: 'Искусство и история', icon: Building2 },
  { name: 'Гастрономия', note: 'Кафе и локальная еда', icon: Utensils },
  { name: 'Природа', note: 'Парки и сады', icon: LandPlot },
  { name: 'Необычное', note: 'Скрытые места', icon: Compass },
  { name: 'Театры', note: 'Сцена и музыка', icon: Theater },
  { name: 'Шопинг', note: 'Магазины и рынки', icon: ShoppingBag },
  { name: 'Ночная жизнь', note: 'Бары и клубы', icon: Moon },
]

function Wizard({
  preferences,
  onPreferencesChange,
  onDone,
  onBack,
}: {
  preferences: TripPreferences
  onPreferencesChange: (update: (current: TripPreferences) => TripPreferences) => void
  onDone: () => void
  onBack: () => void
}) {
  const [step, setStep] = useState(1)
  const [cityOpen, setCityOpen] = useState(false)
  const [originOpen, setOriginOpen] = useState(false)
  const [budgetMode, setBudgetMode] = useState<'daily' | 'total'>('daily')
  const swipeTrackRef = useRef<HTMLButtonElement | null>(null)
  const swipeLabelRef = useRef<HTMLElement | null>(null)
  const swipeBoundsRef = useRef<{ left: number; right: number } | null>(null)
  const swipeStartRef = useRef(0)
  const swipeFiredRef = useRef(false)
  const [swipeX, setSwipeX] = useState(0)
  const [swiping, setSwiping] = useState(false)
  const [activated, setActivated] = useState(false)
  const cities = CITY_OPTIONS
  const {
    city,
    origin,
    startDate,
    endDate,
    adults,
    children,
    groupType,
    interests,
    pace,
    transportModes,
    walkingDistance,
    dailyBudget,
    wishes,
    accessibility,
  } = preferences

  const updatePreference = <K extends keyof TripPreferences,>(
    key: K,
    value: TripPreferences[K],
  ) => onPreferencesChange((current) => ({ ...current, [key]: value }))

  const toggleInterest = (name: string) => {
    onPreferencesChange((current) => ({
      ...current,
      interests: current.interests.includes(name)
        ? current.interests.filter((item) => item !== name)
        : [...current.interests, name],
    }))
  }

  const stepTitles = [
    '',
    'Куда и когда отправимся?',
    'С кем вы путешествуете?',
    'Что вам интересно?',
    'В каком ритме исследуем город?',
    'Что важно учесть в маршруте?',
    'Ваше путешествие начинается здесь',
  ]

  const SWIPE_THUMB_SIZE = 44
  const SWIPE_TRACK_PADDING = 7
  const SWIPE_THRESHOLD = 0.82

  const next = () => setStep((current) => (current < 6 ? current + 1 : current))
  const previous = () => (step === 1 ? onBack() : setStep(step - 1))

  const swipeMax = () => {
    const track = swipeTrackRef.current
    if (!track) return 1
    return Math.max(1, track.clientWidth - SWIPE_THUMB_SIZE - SWIPE_TRACK_PADDING * 2)
  }

  const measureSwipeBounds = () => {
    const track = swipeTrackRef.current
    const label = swipeLabelRef.current
    if (!track || !label) {
      swipeBoundsRef.current = null
      return
    }
    const trackRect = track.getBoundingClientRect()
    const labelRect = label.getBoundingClientRect()
    swipeBoundsRef.current = {
      left: labelRect.left - trackRect.left,
      right: labelRect.right - trackRect.left,
    }
  }

  const triggerSwipeComplete = () => {
    if (swipeFiredRef.current) return
    swipeFiredRef.current = true
    const max = swipeMax()
    setSwipeX(max)
    setSwiping(false)
    setActivated(true)
    void vkHaptic('medium')
    window.setTimeout(() => {
      onDone()
    }, 240)
  }

  const handleSwipeStart = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (step !== 6 || activated || swipeFiredRef.current) return
    measureSwipeBounds()
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // синтетические события и старые браузеры могут не поддерживать захват
    }
    swipeStartRef.current = event.clientX - swipeX
    swipeFiredRef.current = false
    setSwiping(true)
  }

  const handleSwipeMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (step !== 6 || !swiping || activated || swipeFiredRef.current) return
    const max = swipeMax()
    const nextX = Math.min(max, Math.max(0, event.clientX - swipeStartRef.current))
    if (nextX >= max * SWIPE_THRESHOLD) {
      triggerSwipeComplete()
      return
    }
    setSwipeX(nextX)
  }

  const handleSwipeEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (step !== 6 || activated || swipeFiredRef.current) return
    const max = swipeMax()
    const finalX = Math.min(max, Math.max(0, event.clientX - swipeStartRef.current))
    if (finalX >= max * SWIPE_THRESHOLD) {
      triggerSwipeComplete()
      return
    }
    setSwiping(false)
    setSwipeX(0)
  }

  const handleSwipeCancel = () => {
    if (step !== 6 || swipeFiredRef.current) return
    setSwiping(false)
    setSwipeX(0)
  }

  const tripDays = getTripDayCount(startDate, endDate)
  const tripGuests = Math.max(1, adults + children)
  const totalBudget = dailyBudget * tripGuests * tripDays
  const budgetSliderValue = budgetMode === 'daily' ? dailyBudget : totalBudget
  const budgetSliderMin = budgetMode === 'daily' ? 1000 : 1000 * tripGuests * tripDays
  const budgetSliderMax = budgetMode === 'daily' ? 10000 : 10000 * tripGuests * tripDays
  const budgetSliderStep = budgetMode === 'daily' ? 500 : 500 * tripGuests * tripDays
  const budgetProgress = ((budgetSliderValue - budgetSliderMin) / (budgetSliderMax - budgetSliderMin)) * 100
  const updateBudgetFromSlider = (value: number) => {
    if (budgetMode === 'daily') {
      updatePreference('dailyBudget', value)
      return
    }
    const perPersonDay = Math.round(value / (tripGuests * tripDays))
    updatePreference('dailyBudget', Math.min(10000, Math.max(1000, Math.round(perPersonDay / 500) * 500)))
  }
  const paceSummary =
    pace === 'Не спеша'
      ? '2–3 места в день'
      : pace === 'Сбалансированно'
        ? '4–5 мест в день'
        : '6 и больше мест в день'

  const labelBounds = swipeBoundsRef.current
  const thumbLeft = SWIPE_TRACK_PADDING + swipeX
  const thumbRight = thumbLeft + SWIPE_THUMB_SIZE
  const labelPassedThumb = activated || (labelBounds !== null && thumbLeft >= labelBounds.right - 2)
  const labelCollides = !labelPassedThumb
    && labelBounds !== null
    && swipeX > 2
    && thumbRight > labelBounds.left + 2
    && thumbLeft < labelBounds.right - 2
  const labelPhase = labelPassedThumb ? 'after' : labelCollides ? 'hidden' : 'default'

  return (
    <main className="page wizard-page">
      <div className="wizard-top">
        <header className="wizard-header">
          <button className="wizard-back" type="button" onClick={previous} aria-label="Назад"><ArrowLeft size={20} /></button>
          <Brand />
          <span className="wizard-step-count">{step} из 6</span>
        </header>
        <div className="progress">
          {Array.from({ length: 6 }).map((_, index) => (
            <i key={index} className={index < step ? 'filled' : ''} />
          ))}
        </div>
      </div>

      <div className="wizard-heading">
        <h1 className={step === 3 ? 'wizard-title interest-title' : 'wizard-title'}>
        {step === 1 ? (
          <>
            <span>Куда и когда</span><br />
            <span>отправимся?</span>
          </>
        ) : step === 2 ? (
          <>
            <span>С кем вы</span><br />
            <span>путешествуете?</span>
          </>
        ) : step === 3 ? (
          <>
            <span>Что вам</span><br />
            <span>интересно?</span>
          </>
        ) : step === 4 ? (
          <>
            <span>В каком ритме</span><br />
            <span>исследуем город?</span>
          </>
        ) : step === 5 ? (
          <>
            <span>Что важно</span><br />
            <span>учесть в маршруте?</span>
          </>
        ) : step === 6 ? (
          <>
            <span>Ваше путешествие</span><br />
            <span>начинается здесь</span>
          </>
        ) : stepTitles[step]}
        </h1>
        {step === 1 && <p className="subtitle">Начнём с города отправления, направления и дат — остальное подберём под вас.</p>}
        {step === 2 && <p className="subtitle subtitle-lg">Подберём места и впечатления, которые понравятся всей компании.</p>}
        {step === 4 && <p className="subtitle subtitle-lg">Оставим время на спонтанные открытия и удобные перерывы.</p>}
        {step === 5 && <p className="subtitle subtitle-lg">Задайте бюджет и добавьте пожелания — ИИ учтёт их при подборе мест.</p>}
        {step === 6 && <p className="subtitle subtitle-lg">Проверьте ответы. Нажмите на карандаш, если хотите что-то изменить.</p>}
      </div>

      {step === 1 && (
        <div className="wizard-content step-city-dates">
          <div className="field-group">
            <label className="field-label">Город отправления</label>
            <button
              className="select-field"
              type="button"
              aria-expanded={originOpen}
              aria-label={`Точка А — город отправления: ${origin}`}
              onClick={() => {
                setOriginOpen((open) => !open)
                setCityOpen(false)
              }}
            >
              <span className="route-point-badge" aria-hidden="true">А</span>
              <span className="select-field-value">{origin}</span>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
            {originOpen && (
              <div className="wizard-city-picker" role="dialog" aria-label="Город отправления">
                {cities.map((cityName) => (
                  <button
                    key={cityName}
                    type="button"
                    className={origin === cityName ? 'active' : ''}
                    onClick={() => {
                      updatePreference('origin', cityName)
                      setOriginOpen(false)
                    }}
                  >
                    <MapPin size={16} />
                    <span>{cityName}</span>
                    {origin === cityName && <Check size={15} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="field-group">
            <label className="field-label">Город назначения</label>
            <button
              className="select-field"
              type="button"
              aria-expanded={cityOpen}
              aria-label={`Точка Б — город назначения: ${city}`}
              onClick={() => {
                setCityOpen((open) => !open)
                setOriginOpen(false)
              }}
            >
              <span className="route-point-badge" aria-hidden="true">Б</span>
              <span className="select-field-value">{city}</span>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
            {cityOpen && (
              <div className="wizard-city-picker" role="dialog" aria-label="Список городов">
                {cities.map((cityName) => (
                  <button
                    key={cityName}
                    type="button"
                    className={city === cityName ? 'active' : ''}
                    onClick={() => {
                      updatePreference('city', cityName)
                      setCityOpen(false)
                    }}
                  >
                    <MapPin size={16} />
                    <span>{cityName}</span>
                    {city === cityName && <Check size={15} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="field-group">
            <label className="field-label">Даты поездки</label>
            <div className="date-grid">
              <label>
                <span>Туда</span>
                <strong>{formatTripDate(startDate)}</strong>
                <input
                  type="date"
                  value={startDate}
                  max={endDate}
                  onChange={(event) => updatePreference('startDate', event.target.value)}
                  aria-label="Дата начала поездки"
                />
              </label>
              <label>
                <span>Обратно</span>
                <strong>{formatTripDate(endDate)}</strong>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(event) => updatePreference('endDate', event.target.value)}
                  aria-label="Дата окончания поездки"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="wizard-content company-step">
          <div className="trip-types">
            {[
              { name: 'Один', icon: UserRound },
              { name: 'Вдвоём', icon: Heart },
              { name: 'С семьёй', icon: UsersRound },
              { name: 'С друзьями', icon: UsersRound },
            ].map((item) => {
              const Icon = item.icon
              const isSelected = groupType === item.name
              return (
                <button key={item.name} className={isSelected ? 'trip-type selected' : 'trip-type'} type="button" onClick={() => updatePreference('groupType', item.name)}>
                  <span className="trip-type-icon"><Icon size={22} /></span>
                  <span className="trip-type-label">{item.name}</span>
                  {isSelected && <span className="trip-check"><Check size={13} /></span>}
                </button>
              )
            })}
          </div>
          <div className="company-block">
            <h3>Компания</h3>
            <div className="company-counters">
              <div className="counter-row">
                <span><strong>Взрослые</strong><small>От 18 лет</small></span>
                <div>
                  <button type="button" aria-label="Меньше взрослых" onClick={() => onPreferencesChange((current) => ({ ...current, adults: Math.max(1, current.adults - 1) }))}><Minus size={16} /></button>
                  <b>{adults}</b>
                  <button className="blue" type="button" aria-label="Больше взрослых" onClick={() => onPreferencesChange((current) => ({ ...current, adults: current.adults + 1 }))}><Plus size={16} /></button>
                </div>
              </div>
              <div className="counter-row">
                <span><strong>Дети</strong><small>До 18 лет</small></span>
                <div>
                  <button type="button" aria-label="Меньше детей" onClick={() => onPreferencesChange((current) => ({ ...current, children: Math.max(0, current.children - 1) }))}><Minus size={16} /></button>
                  <b>{children}</b>
                  <button className="blue" type="button" aria-label="Больше детей" onClick={() => onPreferencesChange((current) => ({ ...current, children: current.children + 1 }))}><Plus size={16} /></button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="wizard-content interests-step">
          <p className="subtitle">Можно выбрать несколько вариантов — смешаем любимое с новыми открытиями.</p>
          <div className="interest-grid">
            {interestItems.map((item) => {
              const Icon = item.icon
              const selected = interests.includes(item.name)
              return (
                <button key={item.name} type="button" className={selected ? 'interest selected' : 'interest'} onClick={() => toggleInterest(item.name)}>
                  <Icon size={20} />
                  {selected && <Check className="check" size={15} />}
                  <strong>{item.name}</strong><small>{item.note}</small>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="wizard-content movement-step">
          <div className="pace-list">
            {[
              { name: 'Не спеша', note: '2–3 места в день, больше отдыха', icon: Moon },
              { name: 'Сбалансированно', note: '4–5 мест в день, без гонки', icon: Footprints },
              { name: 'Увидеть максимум', note: '6 и больше мест в день', icon: Compass },
            ].map((item) => {
              const Icon = item.icon
              const isSelected = pace === item.name
              return (
                <button key={item.name} type="button" className={isSelected ? 'pace-option selected' : 'pace-option'} onClick={() => updatePreference('pace', item.name)}>
                  <span className="pace-icon"><Icon size={23} /></span>
                  <span className="pace-copy"><strong>{item.name}</strong><small>{item.note}</small></span>
                  <span className="pace-radio">{isSelected && <Check size={13} />}</span>
                </button>
              )
            })}
          </div>
          <div className="transport-block">
            <h3>Как передвигаться?</h3>
            <div className="transport-row">
              {[
                { name: 'Пешком', icon: Footprints },
                { name: 'Метро', icon: TrainFront },
                { name: 'Общественный транспорт', icon: Bus },
                { name: 'Такси', icon: CarFront },
                { name: 'Велосипед', icon: Bike },
              ].map((item) => {
                const Icon = item.icon
                const isSelected = transportModes.includes(item.name)
                return (
                  <button
                    key={item.name}
                    type="button"
                    className={isSelected ? 'selected' : ''}
                    onClick={() => onPreferencesChange((current) => ({
                      ...current,
                      transportModes: current.transportModes.includes(item.name)
                        ? current.transportModes.filter((mode) => mode !== item.name)
                        : [...current.transportModes, item.name],
                    }))}
                  >
                    <Icon size={18} />{item.name}
                  </button>
                )
              })}
            </div>
          </div>
          <label className="distance-field">
            <Footprints size={20} />
            <span>
              <strong>До {walkingDistance} км пешком в день</strong>
              <small>Дальние расстояния — на метро</small>
            </span>
            <select value={walkingDistance} onChange={(event) => updatePreference('walkingDistance', event.target.value)} aria-label="Допустимое расстояние пешком">
              <option value="5">До 5 км пешком в день</option>
              <option value="8">До 8 км пешком в день</option>
              <option value="12">До 12 км пешком в день</option>
            </select>
            <ChevronDown size={18} />
          </label>
        </div>
      )}

      {step === 5 && (
        <div className="wizard-content budget-step">
          <div className="budget-card">
            <div className="budget-amount">
              <strong>{budgetSliderValue.toLocaleString('ru-RU')} ₽</strong>
              <small>{budgetMode === 'daily' ? 'на человека / день' : 'на всю поездку'}</small>
            </div>
            <button
              className="budget-mode-button"
              type="button"
              onClick={() => setBudgetMode((mode) => (mode === 'daily' ? 'total' : 'daily'))}
              aria-label={
                budgetMode === 'daily'
                  ? 'Переключить на бюджет на всю поездку'
                  : 'Переключить на бюджет с человека на день'
              }
            >
              <ArrowLeftRight size={14} />
              {budgetMode === 'daily' ? 'Бюджет на всю поездку' : 'Бюджет с человека на день'}
            </button>
            <div className="budget-slider">
              <div className="budget-track" />
              <div className="budget-fill" style={{ width: `${budgetProgress}%` }} />
              <div className="budget-thumb" style={{ left: `calc(${budgetProgress}% - 10px)` }} />
              <input
                type="range"
                min={budgetSliderMin}
                max={budgetSliderMax}
                step={budgetSliderStep}
                value={budgetSliderValue}
                onChange={(event) => updateBudgetFromSlider(Number(event.target.value))}
                aria-label={budgetMode === 'daily' ? 'Бюджет на человека в день' : 'Бюджет на всю поездку'}
              />
            </div>
            <div className="budget-limits">
              <span>{formatRubles(budgetSliderMin)}</span>
              <span>{formatRubles(budgetSliderMax)}+</span>
            </div>
          </div>
          <div className="budget-section">
            <label className="field-label" htmlFor="trip-wishes">Личные пожелания</label>
            <div className="wishes-field">
              <textarea
                id="trip-wishes"
                maxLength={300}
                value={wishes}
                onChange={(event) => updatePreference('wishes', event.target.value)}
                placeholder="Хотим в Эрмитаж. Начинать день не раньше 10:00."
              />
              <span>{wishes.length} / 300</span>
            </div>
          </div>
          <div className="budget-section">
            <label className="field-label" htmlFor="trip-accessibility">Доступность и ограничения</label>
            <div className="accessibility-field">
              <Accessibility size={20} />
              <select id="trip-accessibility" value={accessibility} onChange={(event) => updatePreference('accessibility', event.target.value)}>
                <option>Без ограничений</option>
                <option>Меньше лестниц</option>
                <option>Безбарьерный маршрут</option>
              </select>
              <ChevronDown size={18} />
            </div>
          </div>
        </div>
      )}

      {step === 6 && (
        <div className="wizard-content summary">
          <div className="summary-card">
            <div className="summary-head">
              <strong>{city}</strong>
              <span>{formatTripRange(startDate, endDate)} · {formatDayCount(getTripDayCount(startDate, endDate))}</span>
            </div>
            {[
              {
                title: 'Город отправления',
                value: origin,
                step: 1,
              },
              {
                title: 'Компания',
                value: `${groupType} · ${adults} взрослых${children ? `, ${children} детей` : ', без детей'}`,
                step: 2,
              },
              { title: 'Интересы', value: interests.join(' · '), step: 3 },
              {
                title: 'Темп и передвижение',
                value: `${paceSummary} · ${transportModes.join(' и ')}`,
                note: `До ${walkingDistance} км пешком в день`,
                step: 4,
              },
              {
                title: 'Бюджет',
                value: budgetMode === 'daily'
                  ? `${dailyBudget.toLocaleString('ru-RU')} ₽ на человека в день`
                  : `${totalBudget.toLocaleString('ru-RU')} ₽ на всю поездку`,
                note: budgetMode === 'daily'
                  ? 'Еда, билеты, транспорт · Без жилья и дороги'
                  : `${dailyBudget.toLocaleString('ru-RU')} ₽ на человека в день · еда, билеты, транспорт`,
                step: 5,
              },
              {
                title: 'Пожелания и ограничения',
                value: wishes || 'Без ограничений',
                note: accessibility,
                step: 5,
              },
            ].map(({ title, value, note, step: editStep }) => (
              <button key={title} type="button" className="summary-row" onClick={() => setStep(editStep)}>
                <span>
                  <strong>{title}</strong>
                  <small>{value}</small>
                  {note && <em>{note}</em>}
                </span>
                <i className="summary-pencil"><Pencil size={16} /></i>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={step === 6 ? 'wizard-footer generate-footer' : 'wizard-footer'}>
        {step === 6 ? (
          <button
            ref={swipeTrackRef}
            className={[
              'generate-button',
              swiping ? 'swiping' : '',
              activated ? 'complete' : '',
              labelPhase === 'hidden' ? 'label-hidden' : '',
              labelPhase === 'after' ? 'label-after' : '',
            ].filter(Boolean).join(' ')}
            type="button"
            onPointerDown={handleSwipeStart}
            onPointerMove={handleSwipeMove}
            onPointerUp={handleSwipeEnd}
            onPointerCancel={handleSwipeCancel}
            aria-disabled={activated}
            aria-label="Сгенерировать маршрут. Свайп вправо"
          >
            <span
              className="generate-fill"
              style={activated ? undefined : { width: `${SWIPE_THUMB_SIZE + swipeX}px` }}
              aria-hidden="true"
            >
              <span className="generate-icon"><ArrowRight size={30} /></span>
            </span>
            <b ref={swipeLabelRef} className="generate-label">Сгенерировать маршрут</b>
          </button>
        ) : (
          <button className="primary" type="button" onClick={next}>Продолжить</button>
        )}
        <small>{step === 6 ? 'Свайп вправо или нажмите · ИИ соберёт план по дням' : 'Ответы можно изменить перед генерацией'}</small>
      </div>
    </main>
  )
}

type HotelCard = {
  title: string
  text: string
  meta: string
  price: string | null
  unit: string
  amount: number | null
  image: string | null
}

type TicketLeg = {
  departure: string
  departureDate: string
  departureStation: string
  arrival: string
  arrivalDate: string
  arrivalStation: string
  duration: string
  trainLabel?: string
  price?: string | null
}

type TicketComparison = {
  label: string
  benchmarkLabel: string
  tone: 'better' | 'worse' | 'same'
}

type TicketCard = {
  title: string
  price: string | null
  amount: number | null
  legs: TicketLeg[]
  returnLegs: TicketLeg[]
  isTransfer: boolean
  transferLabel: string | null
  returnIsTransfer: boolean
  returnTransferLabel: string | null
  comparison: TicketComparison | null
}

type OfferCards = { hotels: HotelCard[]; tickets: TicketCard[] }

function ImageAdBadge({ adInfo, imageUrl }: { adInfo?: AdInfo | null; imageUrl?: string | null }) {
  const [tone, setTone] = useState<'light' | 'dark'>('light')
  useEffect(() => {
    if (!imageUrl) return
    let cancelled = false
    const probe = new Image()
    probe.crossOrigin = 'anonymous'
    probe.onload = () => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 8
        canvas.height = 8
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) return
        context.drawImage(probe, 0, 0, 8, 8)
        const pixels = context.getImageData(0, 0, 8, 8).data
        let luminance = 0
        let count = 0
        for (let index = 0; index < pixels.length; index += 4) {
          luminance += (0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2]) / 255
          count += 1
        }
        if (!cancelled && count > 0) setTone(luminance / count > 0.58 ? 'light' : 'dark')
      } catch {
        if (!cancelled) setTone('light')
      }
    }
    probe.onerror = () => { if (!cancelled) setTone('light') }
    probe.src = imageUrl
    return () => { cancelled = true }
  }, [imageUrl])

  if (!adInfo || !adInfo.isAd) return null
  const advertiser = [adInfo.legalForm, adInfo.advertiserName].filter(Boolean).join(' ')
  const fullLabel = `Реклама. ${advertiser}. ИНН ${adInfo.inn}${adInfo.erid ? `. erid ${adInfo.erid}` : ''}${adInfo.url ? `. ${adInfo.url}` : ''}`
  return (
    <span className={`image-ad-badge tone-${tone}`} role="note" aria-label={fullLabel} title={fullLabel}>
      <span className="image-ad-badge-line">Реклама · {advertiser}</span>
      <span className="image-ad-badge-line">ИНН {adInfo.inn}</span>
    </span>
  )
}

function mergeRoundTripOffers(outbound: OffersPayload, inbound: OffersPayload | null): OffersPayload {
  if (!inbound || !inbound.tickets.length) return outbound
  const usedReturnIds = new Set<string>()
  const tickets: ServerTicket[] = outbound.tickets.map((ticket) => {
    const outboundIsTransfer = Boolean(ticket.hasTransfers || (ticket.legs?.length ?? 0) > 1)
    const candidates = inbound.tickets.filter((item) => item.mode === ticket.mode)
    const outboundNumber = ticket.legs?.[0]?.trainNumber
    const exact = outboundNumber
      ? candidates.find((item) => !usedReturnIds.has(item.id) && item.legs?.[0]?.trainNumber === outboundNumber)
      : undefined
    const sameKind = candidates.find((item) => !usedReturnIds.has(item.id)
      && Boolean(item.hasTransfers || (item.legs?.length ?? 0) > 1) === outboundIsTransfer)
    const fallback = candidates.find((item) => !usedReturnIds.has(item.id))
    const returnTicket = exact || sameKind || fallback
    if (!returnTicket) {
      return {
        ...ticket,
        pricePerPerson: null,
        returnLegs: [],
        returnPricePerPerson: null,
        returnTransferMinutes: null,
        returnTransferHub: null,
        returnHasTransfers: false,
      }
    }
    usedReturnIds.add(returnTicket.id)
    const returnLegs: ServerTicketLeg[] = returnTicket.legs?.length
      ? returnTicket.legs
      : [{
          fromStation: returnTicket.fromStation,
          toStation: returnTicket.toStation,
          departTime: returnTicket.departTime,
          arriveTime: returnTicket.arriveTime,
          departDayOffset: 0,
          arriveDayOffset: 0,
          durationMinutes: returnTicket.durationMinutes ?? null,
          pricePerPerson: returnTicket.pricePerPerson,
          priceSource: returnTicket.priceSource,
        }]
    return {
      ...ticket,
      pricePerPerson: ticket.pricePerPerson !== null && returnTicket.pricePerPerson !== null
        ? ticket.pricePerPerson + returnTicket.pricePerPerson
        : null,
      returnLegs,
      returnPricePerPerson: returnTicket.pricePerPerson,
      returnTransferMinutes: returnTicket.transferMinutes,
      returnTransferHub: returnTicket.transferHub,
      returnHasTransfers: Boolean(returnTicket.hasTransfers || returnLegs.length > 1),
      returnTitle: returnTicket.title,
    }
  })
  return { ...outbound, tickets }
}

function mapTicketLegs(
  rawLegs: ServerTicketLeg[],
  baseDate: string,
  guests: number,
  isTransfer: boolean,
  ticketSource: ServerTicket['source'],
): TicketLeg[] {
  return rawLegs.map((leg) => {
    const legAmount = leg.pricePerPerson === null || leg.pricePerPerson === undefined ? null : leg.pricePerPerson * guests
    const duration = leg.durationMinutes
      ? formatDurationShort(leg.durationMinutes)
      : !isTransfer && ticketSource === 'tutu-directions'
        ? 'на Туту'
        : ''
    const categoryLabel = leg.category === 'common'
      ? 'общий'
      : leg.category === 'econom'
        ? 'эконом'
        : leg.category
    const trainLabel = leg.trainNumber
      ? `Поезд ${leg.trainNumber}${categoryLabel ? ` · ${categoryLabel}` : ''}`
      : categoryLabel
        ? `Поезд · ${categoryLabel}`
        : ''
    return {
      departure: leg.departTime,
      departureDate: formatTripDateAtOffset(baseDate, leg.departDayOffset ?? 0),
      departureStation: leg.fromStation,
      arrival: leg.arriveTime,
      arrivalDate: formatTripDateAtOffset(baseDate, leg.arriveDayOffset ?? 0),
      arrivalStation: leg.toStation,
      duration,
      trainLabel,
      price: isTransfer ? (legAmount === null ? null : formatRubles(legAmount)) : undefined,
    }
  })
}

function TicketRouteBlock({
  legs,
  transferLabel,
  isTransfer,
  guestCount,
  direction,
}: {
  legs: TicketLeg[]
  transferLabel: string | null
  isTransfer: boolean
  guestCount: number
  direction: string
}) {
  return (
    <div className="ticket-direction">
      <span className="ticket-direction-label">{direction}</span>
      {legs.map((leg, index) => (
        <div className="ticket-leg-group" key={`${direction}-${leg.departureDate}-${leg.departureStation}-${index}`}>
          {index > 0 && transferLabel && (
            <div className="ticket-transfer-note">
              {transferLabel.split(' · ').map((part, partIndex) => (
                <span className="ticket-transfer-part" key={`${part}-${partIndex}`}>
                  {partIndex > 0 && <i className="ticket-transfer-sep">·</i>}
                  {part}
                </span>
              ))}
            </div>
          )}
          <div className={isTransfer ? 'ticket-leg transfer-leg' : 'ticket-leg'}>
            <div className="ticket-stop">
              <b>{leg.departure}</b>
              <small>{leg.departureDate}</small>
              <em>{leg.departureStation}</em>
            </div>
            <div className="route-track"><span>{leg.duration || '—'}</span></div>
            <div className="ticket-stop arrival">
              <b>{leg.arrival}</b>
              <small>{leg.arrivalDate}</small>
              <em>{leg.arrivalStation}</em>
            </div>
            {isTransfer && (
              <div className="ticket-leg-meta">
                <span>Плечо {index + 1}{leg.trainLabel ? ` · ${leg.trainLabel}` : ' · поезд'}</span>
                <span>{leg.price ? `${leg.price} на ${guestCount}` : 'цена не подтверждена'}</span>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function buildOfferCards(offers: OffersPayload | null, preferences: TripPreferences): OfferCards {
  const nights = Math.max(1, getTripDayCount(preferences.startDate, preferences.endDate) - 1)
  const guests = Math.max(1, preferences.adults + preferences.children)
  const hotels: HotelCard[] = (offers?.stays ?? []).slice(0, 3).map((stay) => {
    const areaLabel = stay.area === 'center' ? 'Центр' : stay.area === 'suburb' ? 'Пригород' : stay.area === 'outside' ? 'За городом' : ''
    const distanceLabel = areaLabel && stay.distanceToCenterKm !== null
      ? `${areaLabel} · ${stay.distanceToCenterKm} км до центра`
      : ''
    const text = distanceLabel || stay.address || 'Расстояние до центра уточняется'
    const amount = stay.pricePerNight === null ? null : stay.pricePerNight * nights
    return {
      title: stay.title,
      text,
      meta: `${stay.stars ? `${stay.stars}★` : 'Без звёзд'} · ${stay.type}`,
      price: amount === null ? null : formatRubles(amount),
      unit: `за ${formatNightCount(nights)} · ${guests} гост.`,
      amount,
      image: stay.image ?? null,
    }
  })
  const ticketList = offers?.tickets ?? []
  const directTrainAmounts = [...new Set(
    ticketList
      .filter((ticket) => ticket.mode === 'train' && !ticket.hasTransfers && ticket.pricePerPerson !== null)
      .map((ticket) => (ticket.pricePerPerson as number) * guests),
  )].sort((a, b) => a - b)
  const directBenchmark = directTrainAmounts.length ? directTrainAmounts[0] : null
  const directBenchmarkLabel = directTrainAmounts.length
    ? `Прямые поезда: ${directTrainAmounts.map((value) => formatRubles(value)).join(' / ')}`
    : ''
  const tickets: TicketCard[] = ticketList.slice(0, 3).map((ticket) => {
    const amount = ticket.pricePerPerson === null ? null : ticket.pricePerPerson * guests
    const isTransfer = Boolean(ticket.hasTransfers || (ticket.legs?.length ?? 0) > 1)
    const rawLegs = ticket.legs?.length
      ? ticket.legs
      : [{
          fromStation: ticket.fromStation,
          toStation: ticket.toStation,
          departTime: ticket.departTime,
          arriveTime: ticket.arriveTime,
          departDayOffset: 0,
          arriveDayOffset: 0,
          durationMinutes: ticket.durationMinutes ?? null,
          pricePerPerson: ticket.pricePerPerson,
        }]
    const legs = mapTicketLegs(rawLegs, preferences.startDate, guests, isTransfer, ticket.source)
    const rawReturnLegs = ticket.returnLegs ?? []
    const returnIsTransfer = rawReturnLegs.length > 0 && Boolean(ticket.returnHasTransfers || rawReturnLegs.length > 1)
    const returnLegs = rawReturnLegs.length > 0
      ? mapTicketLegs(rawReturnLegs, preferences.endDate, guests, returnIsTransfer, ticket.source)
      : []
    const comparison: TicketComparison | null = isTransfer && amount !== null && directBenchmark !== null
      ? (() => {
          const difference = amount - directBenchmark
          const label = difference < 0
            ? `Экономия: ${formatRubles(Math.abs(difference))}`
            : difference > 0
              ? `Дороже на: ${formatRubles(difference)}`
              : 'Цена как у прямого поезда'
          const tone: TicketComparison['tone'] = difference < 0 ? 'better' : difference > 0 ? 'worse' : 'same'
          return { label, benchmarkLabel: directBenchmarkLabel, tone }
        })()
      : null
    const transferLabel = isTransfer && (ticket.transferHub || ticket.transferMinutes)
      ? `${ticket.transferHub ? `Пересадка: ${ticket.transferHub}` : 'Пересадка'}${ticket.transferMinutes ? ` · ожидание ${formatDurationShort(ticket.transferMinutes)}` : ''}`
      : null
    const returnTransferLabel = returnIsTransfer && (ticket.returnTransferHub || ticket.returnTransferMinutes)
      ? `${ticket.returnTransferHub ? `Пересадка: ${ticket.returnTransferHub}` : 'Пересадка'}${ticket.returnTransferMinutes ? ` · ожидание ${formatDurationShort(ticket.returnTransferMinutes)}` : ''}`
      : null
    return {
      title: ticket.title,
      price: amount === null ? null : formatRubles(amount),
      amount,
      legs,
      returnLegs,
      isTransfer,
      transferLabel,
      returnIsTransfer,
      returnTransferLabel,
      comparison,
    }
  })
  return { hotels, tickets }
}

function LoadingState({
  title,
  subtitle,
  onBack,
  backLabel,
}: {
  title: string
  subtitle: string
  onBack: () => void
  backLabel: string
}) {
  return (
    <main className="page loading-page" role="status" aria-live="polite" aria-busy="true">
      <header className="offers-header">
        <button className="icon-button" type="button" onClick={onBack} aria-label={backLabel}>
          <ArrowLeft size={22} />
        </button>
        <Brand />
        <div />
      </header>
      <section className="loading-content">
        <h1 className="loading-title">{title}</h1>
        <p className="loading-subtitle">{subtitle}</p>
        <div className="loading-progress" aria-hidden="true"><span /></div>
      </section>
    </main>
  )
}

function OffersLoadingScreen({ onBack }: { onBack: () => void }) {
  return (
    <LoadingState
      title="Ищем варианты поездки"
      subtitle="Подбираем билеты и жильё — обычно это занимает несколько секунд"
      onBack={onBack}
      backLabel="Назад к параметрам поездки"
    />
  )
}

function RouteGenerationScreen({ onCancel }: { onCancel: () => void }) {
  return (
    <LoadingState
      title="Генерируем маршрут"
      subtitle="Раскладываем поездку по дням с учётом интересов, темпа, бюджета и ваших пожеланий"
      onBack={onCancel}
      backLabel="Отменить генерацию и вернуться к вариантам"
    />
  )
}

function OffersPage({
  onDone,
  onBack,
  selections,
  onSelect,
  favorites,
  onToggleFavorite,
  preferences,
  partners,
  onPartner,
  offers,
  offersLoading,
}: {
  onDone: () => void
  onBack: () => void
  selections: OfferSelections
  onSelect: (category: keyof OfferSelections, title: string) => void
  favorites: FavoriteItem[]
  onToggleFavorite: (category: OfferCategory, title: string) => void
  preferences: TripPreferences
  partners: Partner[]
  onPartner: (partner: Partner, offerTitle: string, event: MouseEvent<HTMLAnchorElement>) => void
  offers: OffersPayload | null
  offersLoading: boolean
}) {
  const [noticeAccepted, setNoticeAccepted] = useState(() => {
    try {
      return window.localStorage.getItem(OFFERS_NOTICE_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  if (offersLoading) {
    return <OffersLoadingScreen onBack={onBack} />
  }

  const cards = buildOfferCards(offers, preferences)
  const isFavorite = (category: OfferCategory, title: string) =>
    favorites.some((item) => item.category === category && item.title === title)
  const hasCompleteSelection = Boolean(selections.hotel && selections.ticket)
  const canGenerate = hasCompleteSelection && noticeAccepted
  const guestCount = preferences.adults + preferences.children
  const partnerFor = (category: Partner['category']) =>
    partners.find((partner) => partner.category === category)
  const hotelAdInfo = partnerFor('hotel')?.adInfo ?? SHOWCASE_AD_INFO
  const acceptNotice = () => {
    setNoticeAccepted(true)
    try {
      window.localStorage.setItem(OFFERS_NOTICE_STORAGE_KEY, '1')
    } catch {
      // localStorage may be unavailable
    }
  }

  return (
    <main className={noticeAccepted ? 'page offers-page' : 'page offers-page has-notice'}>
      <header className="offers-header">
        <button className="icon-button" type="button" onClick={onBack}><ArrowLeft size={22} /></button>
        <Brand />
        <div />
      </header>
      <section className="offer-section hotels-section">
        <div className="hotels-heading">
          <h2>Где остановиться</h2>
        </div>
        <div className="hotel-list">
          {cards.hotels.map((offer) => {
            const isSelected = selections.hotel === offer.title
            return (
              <article className={isSelected ? 'hotel-card selected' : 'hotel-card'} key={offer.title}>
                {offer.image && (
                  <div className="hotel-card-media">
                    <img
                      src={offer.image}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(event) => { event.currentTarget.parentElement?.style.setProperty('display', 'none') }}
                    />
                    <ImageAdBadge adInfo={hotelAdInfo} imageUrl={offer.image} />
                  </div>
                )}
                <div className="hotel-copy">
                  <strong>{offer.title}</strong>
                  <small>{offer.text}</small>
                  <small>{offer.meta}</small>
                </div>
                <div className="hotel-footer">
                  <span><b>{offer.price ?? 'цена не подтверждена'}</b><small>{offer.price ? offer.unit : 'источник цены не подключён'}</small></span>
                  <div className="offer-actions">
                    <button className={isFavorite('hotel', offer.title) ? 'offer-favorite active' : 'offer-favorite'} type="button" aria-label={isFavorite('hotel', offer.title) ? 'Убрать из избранного' : 'В избранное'} onClick={() => onToggleFavorite('hotel', offer.title)}>
                      <Heart size={16} fill={isFavorite('hotel', offer.title) ? 'currentColor' : 'none'} />
                    </button>
                    <button type="button" onClick={() => onSelect('hotel', offer.title)}>
                      {isSelected ? 'Выбрано' : 'Выбрать'}
                    </button>
                    {partnerFor('hotel') && (
                      <a
                        className="partner-link"
                        href={HOTEL_PARTNER_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Перейти к отелям для ${offer.title}`}
                        onClick={(event) => onPartner(partnerFor('hotel')!, offer.title, event)}
                      >
                        <ArrowRight size={15} />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section className="offer-section tickets-section">
        <h2>Как добраться</h2>
        <div className="ticket-list">
          {cards.tickets.map((ticket) => {
            const isSelected = selections.ticket === ticket.title
            return (
              <article className={isSelected ? 'ticket-card selected' : 'ticket-card'} key={ticket.title}>
                <strong className="ticket-title">{ticket.title}</strong>
                <div className="ticket-legs">
                  <TicketRouteBlock
                    legs={ticket.legs}
                    transferLabel={ticket.transferLabel}
                    isTransfer={ticket.isTransfer}
                    guestCount={guestCount}
                    direction="Туда"
                  />
                  {ticket.returnLegs.length > 0 && (
                    <TicketRouteBlock
                      legs={ticket.returnLegs}
                      transferLabel={ticket.returnTransferLabel}
                      isTransfer={ticket.returnIsTransfer}
                      guestCount={guestCount}
                      direction="Обратно"
                    />
                  )}
                </div>
                {ticket.comparison && (
                  <div className={`ticket-economy ${ticket.comparison.tone}`}>
                    <strong>{ticket.comparison.label}</strong>
                    <small>{ticket.comparison.benchmarkLabel}</small>
                  </div>
                )}
                <div className="ticket-footer">
                  <span className="ticket-price">
                    {ticket.price ? (
                      <>
                        <b>{ticket.isTransfer ? `Итого: ${ticket.price}` : ticket.price}</b>
                        <small>туда-обратно · на {guestCount} чел.</small>
                      </>
                    ) : (
                      <>
                        <b className="ticket-price-pending">Цена не подтверждена</b>
                        <small>источник не подключён</small>
                      </>
                    )}
                  </span>
                  <div className="offer-actions">
                    <button className={isFavorite('ticket', ticket.title) ? 'offer-favorite active' : 'offer-favorite'} type="button" aria-label={isFavorite('ticket', ticket.title) ? 'Убрать из избранного' : 'В избранное'} onClick={() => onToggleFavorite('ticket', ticket.title)}>
                      <Heart size={16} fill={isFavorite('ticket', ticket.title) ? 'currentColor' : 'none'} />
                    </button>
                    <button type="button" onClick={() => onSelect('ticket', ticket.title)}>
                      {isSelected ? 'Выбрано' : 'Выбрать'}
                    </button>
                    {partnerFor('ticket') && (
                      <a
                        className="partner-link"
                        href={partnerFor('ticket')!.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Перейти к партнёру для ${ticket.title}`}
                        onClick={(event) => onPartner(partnerFor('ticket')!, ticket.title, event)}
                      >
                        <ArrowRight size={15} />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <button className="primary offers-primary" type="button" onClick={onDone} disabled={!canGenerate}>
        Сформировать маршрут <ArrowRight size={18} />
      </button>
      <small className="offers-help">
        {!hasCompleteSelection
          ? 'Выберите вариант жилья и билета.'
          : !noticeAccepted
            ? 'Подтвердите согласие с условиями, чтобы сформировать маршрут.'
            : 'Выборы сохранены. Можно собрать маршрут.'}
      </small>
      {!noticeAccepted && (
        <aside className="offers-notice" role="dialog" aria-label="Уведомление о ценах и ответственности">
          <p>
            Цены являются примерными и ориентировочными. Сервис «Русин» не несёт ответственности за возврат билетов
            и иные обязательства по покупке — оформление и покупка происходят на сайте партнёра.
          </p>
          <button className="offers-notice-accept" type="button" onClick={acceptNotice}>Согласен</button>
        </aside>
      )}
    </main>
  )
}

function ItineraryPage({ onBack, trip, cards }: { onBack: () => void; trip: SavedTrip; cards: OfferCards }) {
  const { preferences, selections } = trip
  const selectedHotel = cards.hotels.find((offer) => offer.title === selections.hotel)
  const selectedTicket = cards.tickets.find((offer) => offer.title === selections.ticket)
  const aiRoute = trip.generatedRoute
  const offlineKey = `rusin-offline-itinerary:${trip.id}`
  const [offlineSaved, setOfflineSaved] = useState(() => localStorage.getItem(offlineKey) !== null)
  const [selectedDay, setSelectedDay] = useState(1)
  const tripDays = getTripDayCount(preferences.startDate, preferences.endDate)
  const guestCount = preferences.adults + preferences.children
  const dailyLimit = preferences.dailyBudget * guestCount

  useEffect(() => {
    setSelectedDay(1)
  }, [trip.id])

  const hotelPrice = selectedHotel?.amount ?? 0
  const ticketPrice = selectedTicket?.amount ?? 0
  const costScale = guestCount / 2 * tripDays / 4
  const foodBudget = Math.round(18000 * costScale)
  const museumsBudget = Math.round(6000 * costScale)
  const transportBudget = Math.round(1000 * costScale)
  const cityBudget = foodBudget + museumsBudget + transportBudget
  const travelBudget = hotelPrice + ticketPrice
  const tripBudget = cityBudget + travelBudget
  const budgetRemainder = dailyLimit * tripDays - cityBudget
  const formatLeg = (leg: TicketLeg, date: string) =>
    `${formatTripDate(date)} · ${leg.departureStation} ${leg.departure} → ${leg.arrivalStation} ${leg.arrival}`
  const selectedDate = new Date(`${preferences.startDate}T00:00:00`)
  selectedDate.setDate(selectedDate.getDate() + Math.min(selectedDay - 1, Math.max(0, tripDays - 1)))
  const selectedDateLabel = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    weekday: 'long',
  }).format(selectedDate)
  const aiDays = aiRoute?.days ?? []
  const selectedAiDay = aiDays.find((day) => day.index === selectedDay) ?? aiDays[selectedDay - 1]
  const selectDay = (dayNumber: number) => {
    setSelectedDay(dayNumber)
    window.setTimeout(() => {
      const target = document.getElementById('selected-itinerary-day')
      if (!target) return
      const pageElement = target.closest('.page') as HTMLElement | null
      if (!pageElement) return
      const headerHeight = pageElement.querySelector<HTMLElement>('.offers-header')?.getBoundingClientRect().height ?? 64
      const targetRect = target.getBoundingClientRect()
      const pageRect = pageElement.getBoundingClientRect()
      pageElement.scrollTo({
        top: pageElement.scrollTop + targetRect.top - pageRect.top - headerHeight - 12,
        behavior: 'smooth',
      })
    }, 0)
  }
  const dayStops = [
    {
      time: '10:15',
      title: 'Дворцовая площадь',
      duration: '10:15–10:45 · 30 мин',
      description: 'Арка Главного штаба, фасады и фотографии без спешки. Бесплатная прогулка.',
      image: null,
      transfer: '10:45–11:00 · к входу в музей, 0,3 км; 10 мин на контроль. При очереди сократите площадь.',
    },
    {
      time: '11:00',
      title: 'Эрмитаж',
      duration: '11:00–14:00 · 3 часа',
      description: 'Парадные залы и европейская живопись. Самостоятельно, с перерывом; ≈ 2 км внутри. Вход заложен в музейный бюджет. Сеанс 11:00 нужно подтвердить, это не купленный билет.',
      image: null,
      transfer: '14:00–14:30 · 1,1 км пешком до кафе, 20 мин пути + 10 мин запаса.',
    },
    {
      time: '14:30',
      title: '«Укроп» · Малая Конюшенная',
      duration: '14:30–15:30 · 1 час',
      description: 'Вегетарианский обед: суп, горячее и чай. Время для отдыха; актуальное меню и столик уточните перед визитом.',
      image: null,
      transfer: '15:30–16:00 · ≈ 1,2 км пешком к Александровскому саду, включая запас 10 мин.',
    },
    {
      time: '16:00',
      title: 'Александровский сад',
      duration: '16:00–17:00 · 1 час',
      description: 'Вид на Адмиралтейство, скамейки и спокойная прогулка. В дождь — длиннее отдых в кафе вместо сада.',
      image: null,
      transfer: '17:00–17:50 · 8 мин пешком к «Адмиралтейской», линия 5 до «Садовой» — 4 мин; 10 мин на вход/выход, 12 мин пешком к кафе + 16 мин запаса. Без пересадки.',
    },
    {
      time: '18:00',
      title: '«Рада & К» · ужин',
      duration: '18:00–19:00 · 1 час',
      description: 'Вегетарианское кафе на Гороховой. После ужина — свободный вечер; без дополнительных обязательных точек.',
      image: null,
      transfer: '19:00–19:40 · в отель: пешком к «Садовой», линия 5 до «Адмиралтейской», затем пешком; ≈ 1 км ходьбы, 10 мин запаса.',
    },
  ]
  const saveOffline = () => {
    localStorage.setItem(offlineKey, JSON.stringify({
      city: preferences.city,
      dates: formatTripRange(preferences.startDate, preferences.endDate),
      hotel: selectedHotel ?? null,
      ticket: selectedTicket ?? null,
      generatedRoute: aiRoute ?? null,
      dayStops,
      budget: { city: cityBudget, travel: travelBudget, total: tripBudget },
    }))
    setOfflineSaved(true)
  }
  const shareItinerary = () => {
    void shareVkText(
      `Русин: ${preferences.city}, ${formatTripRange(preferences.startDate, preferences.endDate)}. ` +
      (selectedHotel ? `Жильё: ${selectedHotel.title}. ` : '') +
      'Маршрут собран ИИ и сохранён в приложении.',
    )
  }

  return (
    <main className="page itinerary-page">
      <header className="offers-header">
        <button className="icon-button" type="button" onClick={onBack}><ArrowLeft size={22} /></button>
        <Brand /><div />
      </header>
      <div className="itinerary-hero" style={{ backgroundImage: cityBackground(preferences.city) }} title={cityPhotoCredit(preferences.city)}>
        <span className="itinerary-category">{preferences.interests[0] || 'Путешествие'}</span>
        <div className="itinerary-city">
          <small>{preferences.city === 'Санкт-Петербург' ? 'СЕВЕРНАЯ СТОЛИЦА РОССИИ' : 'ГОРОД В ВАШЕМ МАРШРУТЕ'}</small>
          <strong>{preferences.city}</strong>
          <div className="itinerary-tags">
            <span>{preferences.adults} взрослых{preferences.children ? ` · ${preferences.children} детей` : ''}</span>
            <span><CalendarDays size={10} />{formatTripRange(preferences.startDate, preferences.endDate)}</span>
          </div>
        </div>
      </div>
      <div className="itinerary-summary">
        <div className="itinerary-bookings">
          {selectedHotel && (
            <div className="booking-detail">
              <Building2 size={18} />
              <div>
                <strong>{selectedHotel.title}</strong>
                <small>{selectedHotel.meta.replace(/\d+ взрослых/, formatGuestCount(preferences.adults, preferences.children))}<br />{formatTripRange(preferences.startDate, preferences.endDate)} · {formatNightCount(Math.max(1, tripDays - 1))} · {selectedHotel.price ?? 'цена не подтверждена'}<br />Заезд с 16:00 · выезд до 12:00</small>
              </div>
            </div>
          )}
          {selectedTicket && (
            <>
              {selectedHotel && <div className="booking-divider" />}
              <div className="booking-detail">
                <TrainFront size={18} />
                <div>
                  <strong>{selectedTicket.title}</strong>
                  <small>
                    {selectedTicket.legs.map((leg, index) => (
                      <span key={`${leg.departureStation}-${leg.departure}-${index}`}>
                        {index > 0 && <br />}
                        {formatLeg(leg, index === 0 ? preferences.startDate : preferences.endDate)}
                      </span>
                    ))}
                  </small>
                </div>
              </div>
            </>
          )}
          {!selectedHotel && !selectedTicket && (
            <div className="ai-only-bookings">
              <Sparkles size={18} />
              <span><strong>Маршрут собран ИИ</strong><small>Жильё и билеты подберём отдельным предложением.</small></span>
            </div>
          )}
        </div>
      </div>
      <section className="days-overview">
        <h2>План на {formatDayCount(tripDays)}</h2>
        <div className="day-tabs" style={{ gridTemplateColumns: `repeat(${Math.min(tripDays, 4)}, minmax(0, 1fr))` }}>
          {Array.from({ length: tripDays }, (_, index) => {
            const date = new Date(`${preferences.startDate}T00:00:00`)
            date.setDate(date.getDate() + index)
            const dateLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date)
            const aiDay = aiDays.find((day) => day.index === index + 1) ?? aiDays[index]
            const highlight = aiDay?.theme || aiDay?.title || (index === 0 ? 'Приезд' : index === tripDays - 1 ? 'Отъезд' : 'Свободно')
            return (
              <button
                key={dateLabel}
                type="button"
                className={selectedDay === index + 1 ? 'day-tab active' : 'day-tab'}
                aria-pressed={selectedDay === index + 1}
                onClick={() => selectDay(index + 1)}
              >
                <span>{dateLabel}</span><small>{highlight}</small>
              </button>
            )
          })}
        </div>
      </section>
      <section className="itinerary-day" id="selected-itinerary-day">
        <div className="itinerary-day-header">
          <span>{aiRoute ? `МАРШРУТ ИИ · ${formatDayCount(tripDays)}` : `ДЕНЬ ${selectedDay} · ${selectedDateLabel.toLocaleUpperCase('ru-RU')}`}</span>
          <p>{aiRoute
            ? aiRoute.routeSubtitle || `${aiRoute.days.reduce((total, day) => total + day.stops.length, 0)} точек · ${preferences.transportModes.join(', ') || 'транспорт не выбран'}`
            : <>5 мест · ≈ 7,2 км · {preferences.transportModes.join(', ') || 'транспорт не выбран'}<br />Лимит: {formatRubles(dailyLimit)} в день</>}
          </p>
        </div>
        <div className="itinerary-timeline">
          {aiRoute?.days?.length ? (
            selectedAiDay ? (
              <section className="ai-route-day-section" key={`${selectedDay}-${selectedAiDay.index}`}>
                <header className="ai-route-day-header">
                  <span>ДЕНЬ {selectedDay} · {selectedDateLabel.toLocaleUpperCase('ru-RU')}</span>
                  <h2>{selectedAiDay.title}</h2>
                  {(selectedAiDay.distanceLabel || selectedAiDay.transportLabel) && (
                    <p>{[selectedAiDay.distanceLabel, selectedAiDay.transportLabel].filter(Boolean).join(' · ')}</p>
                  )}
                </header>
                <div className="itinerary-timeline ai-route-timeline">
                  {selectedAiDay.stops.map((stopOrText, stopIndex) => {
                    const stop = typeof stopOrText === 'string'
                      ? {
                        time: stopIndex === 0 ? '10:00' : `${10 + stopIndex * 2}:00`,
                        title: stopOrText,
                        duration: 'Уточнить длительность',
                        description: stopOrText,
                        transfer: 'Переезд уточнить по навигатору',
                      }
                      : stopOrText
                    return (
                      <div className="itinerary-stop ai-day" key={`${selectedDay}-${stopIndex}`}>
                        <div className="stop-time">
                          <time>{stop.time}</time>
                          <span />
                        </div>
                        <div className="stop-details">
                          <article className="stop-card ai-route-day">
                            <strong>{stop.title}</strong>
                            <small>{stop.duration}</small>
                            <p>{stop.description}</p>
                          </article>
                          {stop.transfer && (
                            <div className="transfer-note"><MapPin size={14} /><span>{stop.transfer}</span></div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : (
              <p className="ai-route-empty-day">План для этого дня уточняется.</p>
            )
          )
            : dayStops.map((stop) => (
              <div className="itinerary-stop" key={stop.time}>
                <div className="stop-time">
                  <time>{stop.time}</time>
                  <span />
                </div>
                <div className="stop-details">
                  <article className="stop-card">
                    {stop.image && (
                      <span className="stop-card-media">
                        <img src={stop.image} alt="" />
                      </span>
                    )}
                    <strong>{stop.title}</strong>
                    <small>{stop.duration}</small>
                    <p>{stop.description}</p>
                    {stop.title === 'Эрмитаж' && <button type="button"><MapPin size={14} /> Маршрут до Эрмитажа</button>}
                  </article>
                  <div className="transfer-note"><MapPin size={14} /><span>{stop.transfer}</span></div>
                </div>
              </div>
            ))}
        </div>
      </section>
      <section className="itinerary-budget">
        <h2>Бюджет</h2>
        <div className="budget-line"><span>В городе · еда, музеи и транспорт</span><b>{formatRubles(cityBudget)}</b></div>
        <p>Оценка для {guestCount} путешественников: еда {formatRubles(foodBudget)}, музеи {formatRubles(museumsBudget)}, транспорт {formatRubles(transportBudget)}.</p>
        <div className="budget-line"><span>Отель + дорога · отдельно</span><b>{formatRubles(travelBudget)}</b></div>
        <div className="budget-divider" />
        <div className="budget-line total"><span>Вся поездка · оценка</span><b>{formatRubles(tripBudget)}</b></div>
        <p>{budgetRemainder >= 0
          ? `В лимите на весь маршрут остаётся ${formatRubles(budgetRemainder)}.`
          : `Оценка превышает лимит на ${formatRubles(Math.abs(budgetRemainder))}.`}</p>
      </section>
      <section className="take-itinerary">
        <h2>Возьмите маршрут<br />с собой</h2>
        <p>Два способа держать план под рукой. Выберите действие — ничего ещё не скачано.</p>
        <button className="download-action" type="button" onClick={() => window.print()}><Download size={20} />Скачать PDF</button>
        <small>Экспорт в отдельный файл: расписание и заметки. Не сохраняет маршрут в профиле.</small>
        <button className="offline-action" type="button" onClick={shareItinerary}>
          <Map size={20} />Поделиться маршрутом
        </button>
        <small>Откроет список контактов или сохранит текст для публикации через VK.</small>
        <button className="offline-action" type="button" onClick={saveOffline}>
          <Download size={20} />{offlineSaved ? 'Сохранено офлайн' : 'Сохранить офлайн'}
        </button>
        <small>{offlineSaved
          ? 'Маршрут сохранён на этом устройстве.'
          : 'Сохранение внутри приложения: план и адреса без интернета.'}
        </small>
      </section>
    </main>
  )
}

function RoutesPage({
  onOpen,
  onBack,
  onProfile,
  onNew,
  trips,
}: {
  onOpen: (id: string) => void
  onBack: () => void
  onProfile: () => void
  onNew: () => void
  trips: SavedTrip[]
}) {
  return (
    <main className="page routes-page">
      <header className="routes-header">
        <button className="icon-button" type="button" onClick={onBack} aria-label="Назад"><ArrowLeft size={22} /></button>
        <span>Мои маршруты</span>
        <button className="routes-profile" type="button" onClick={onProfile} aria-label="Профиль">
          <span><UserRound size={20} /></span>
        </button>
      </header>
      <h1>Ваши маршруты</h1>
      <p>Возвращайтесь к планам и продолжайте с того места, где остановились</p>
      {trips.length === 0 ? (
        <div className="empty-routes">
          <strong>Пока нет сохранённых маршрутов</strong>
          <span>Заполните анкету, выберите предложения и соберите план поездки.</span>
          <button type="button" onClick={onNew}>Создать маршрут</button>
        </div>
      ) : trips.map((trip) => (
        <button
          className="route-card"
          key={trip.id}
          type="button"
          onClick={() => onOpen(trip.id)}
          style={{ backgroundImage: cityBackground(trip.preferences.city) }}
        title={cityPhotoCredit(trip.preferences.city)}
      >
        <span className="route-category">{trip.preferences.interests[0] || 'Путешествие'}</span>
          <div className="route-card-content">
            <small>ВАШ МАРШРУТ</small>
            <strong>{trip.preferences.city}</strong>
            <div className="route-tags">
              <span>{trip.preferences.adults} взрослых{trip.preferences.children ? ` · ${trip.preferences.children} детей` : ''}</span>
              <span><CalendarDays size={10} />{formatTripRange(trip.preferences.startDate, trip.preferences.endDate)}</span>
            </div>
          </div>
        </button>
      ))}
    </main>
  )
}

function FavoritesPage({
  onSearch,
  onProfile,
  onExplore,
  favorites,
  onRemove,
  cards,
}: {
  onSearch: () => void
  onProfile: () => void
  onExplore: () => void
  favorites: FavoriteItem[]
  onRemove: (favorite: FavoriteItem) => void
  cards: OfferCards
}) {
  const [tab, setTab] = useState('Все')
  const categoryForTab: Record<string, FavoriteItem['category'] | null> = {
    Все: null,
    Жильё: 'hotel',
    Билеты: 'ticket',
  }
  const visibleFavorites = favorites.filter((favorite) => {
    const category = categoryForTab[tab]
    return category === null || favorite.category === category
  })

  return (
    <main className="page favorites-page">
      <header className="routes-header">
        <button className="icon-button" type="button" onClick={onSearch} aria-label="Поиск"><Search size={20} /></button>
        <span>ИЗБРАННОЕ</span>
        <button className="routes-profile" type="button" onClick={onProfile} aria-label="Профиль">
          <span><UserRound size={20} /></span>
        </button>
      </header>
      <h1>Избранное</h1>
      <p>Сохранённые варианты</p>
      <div className="favorite-tabs">
        {['Все', 'Жильё', 'Билеты'].map((name) => <button key={name} type="button" className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {visibleFavorites.length === 0 ? (
        <div className="empty-favorite">
          <span>{favorites.length === 0 ? 'Пока ничего нет (' : 'В этой категории пока пусто'}</span>
          <button type="button" onClick={onExplore}>Найти что-то интересное</button>
        </div>
      ) : (
        <div className="favorite-list">
          {visibleFavorites.map((favorite) => {
            const details = favorite.category === 'hotel'
              ? cards.hotels.find((offer) => offer.title === favorite.title)
              : favorite.category === 'ticket'
                ? cards.tickets.find((offer) => offer.title === favorite.title)
                : undefined
            const categoryLabel = {
              hotel: 'Жильё',
              ticket: 'Билеты',
              place: 'Место',
            }[favorite.category]
            const description = details && 'text' in details
              ? details.text
              : favorite.category === 'ticket'
                  ? 'Вариант дороги до города'
                  : 'Место для будущего путешествия'
            const price = details?.price ?? null

            return (
              <article className="favorite-entry" key={`${favorite.category}:${favorite.title}`}>
                <div>
                  <small>{categoryLabel}</small>
                  <strong>{favorite.title}</strong>
                  <p>{description}</p>
                </div>
                <footer>
                  {price && <b>{price}</b>}
                  <button type="button" onClick={() => onRemove(favorite)}>Убрать</button>
                </footer>
              </article>
            )
          })}
        </div>
      )}
    </main>
  )
}

function ProfilePage({
  onBack,
  onRoutes,
  onFavorites,
  onDocs,
  routeCount,
  favoriteCount,
  backendAvailable,
  userEmail,
  onAuth,
  onLogout,
  authMessage,
  vkUser,
}: {
  onBack: () => void
  onRoutes: () => void
  onFavorites: () => void
  onDocs: () => void
  routeCount: number
  favoriteCount: number
  backendAvailable: boolean
  userEmail: string | null
  onAuth: (mode: 'login' | 'register', email: string, password: string) => void
  onLogout: () => void
  authMessage: string | null
  vkUser: VkUser | null
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // В VK Mini App пользователь уже авторизован через VK
  return (
    <main className="page profile-page">
      <header className="routes-header profile-header">
        <button className="icon-button" type="button" onClick={onBack} aria-label="Назад"><ArrowLeft size={22} /></button>
        <span>Профиль</span>
        <div />
      </header>
      <h1>Твои путешествия</h1>
      {(userEmail || vkUser) && (
        <>
          <p className="profile-note">Данные профиля сохранены на устройстве и синхронизируются с аккаунтом.</p>
          {vkUser && (
            <section className="profile-vk">
              {vkUser.photo200 && <img src={vkUser.photo200} alt="" />}
              <span><strong>{vkUser.firstName} {vkUser.lastName}</strong><small>VK Mini App</small></span>
            </section>
          )}
          <button className="profile-link" type="button" onClick={onRoutes}>
            <Map size={20} />
            <span><strong>Мои маршруты</strong><small>{routeCount} сохранено</small></span>
            <ArrowRight size={18} />
          </button>
          <button className="profile-link" type="button" onClick={onFavorites}>
            <Heart size={20} />
            <span><strong>Избранное</strong><small>{favoriteCount} вариантов сохранено</small></span>
            <ArrowRight size={18} />
          </button>
        </>
      )}
      <button className="profile-link profile-docs-card" type="button" onClick={onDocs}>
        <BookOpen size={20} />
        <span><strong>Документация</strong><small>Соглашения, лицензии и материалы проекта</small></span>
        <ArrowRight size={18} />
      </button>
      <section className="profile-auth">
        <h2>{userEmail ? 'Аккаунт' : vkUser ? 'Аккаунт VK' : 'Вход и синхронизация'}</h2>
        {userEmail ? (
          <>
            <strong className="profile-email">{userEmail}</strong>
            <button className="profile-auth-submit" type="button" onClick={onLogout}>Выйти</button>
          </>
        ) : vkUser ? (
          <p className="profile-auth-message">Вы вошли через VK. Данные синхронизируются автоматически.</p>
        ) : (
          <>
            <div className="profile-auth-tabs">
              <button className={mode === 'login' ? 'active' : ''} type="button" onClick={() => setMode('login')}>Войти</button>
              <button className={mode === 'register' ? 'active' : ''} type="button" onClick={() => setMode('register')}>Создать аккаунт</button>
            </div>
            <label>
              Email
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </label>
            <label>
              Пароль
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            </label>
            <button
              className="profile-auth-submit"
              type="button"
              disabled={!backendAvailable || !email.trim() || password.length < 8}
              onClick={() => onAuth(mode, email, password)}
            >
              {mode === 'login' ? 'Войти' : 'Зарегистрироваться'}
            </button>
            <p className="profile-auth-note">Регистрация нужна для синхронизации данных между устройствами. В VK Mini App авторизация происходит автоматически.</p>
          </>
        )}
        {authMessage && <p className="profile-auth-message">{authMessage}</p>}
        {!backendAvailable && <p className="profile-auth-message">Backend сейчас недоступен. Данные остаются на устройстве.</p>}
      </section>
    </main>
  )
}

type DocBlock =
  | { type: 'text'; heading?: string; paragraphs: string[] }
  | { type: 'list'; heading?: string; items: string[] }
  | { type: 'photoCredits'; heading?: string; intro?: string; outro?: string }

type DocumentationDoc = {
  id: string
  title: string
  version: string
  updated: string
  placeholder?: boolean
  blocks?: DocBlock[]
}

type DocumentationGroup = {
  id: string
  title: string
  icon: ComponentType<{ size?: number }>
  docs: DocumentationDoc[]
}

const DOC_VERSION = '1.1'
const DOC_UPDATED = '25.12.2026'

function doc(
  id: string,
  title: string,
  blocks?: DocBlock[],
  placeholder = false,
): DocumentationDoc {
  return { id, title, version: DOC_VERSION, updated: DOC_UPDATED, blocks, placeholder }
}

const DOCUMENTATION_GROUPS: DocumentationGroup[] = [
  {
    id: 'legal',
    title: 'Правовая информация и соглашения',
    icon: ClipboardList,
    docs: [
      doc('user-agreement', 'Пользовательское соглашение', [
        {
          type: 'text',
          heading: '1. Общие положения',
          paragraphs: [
            '1.1. Настоящее Пользовательское соглашение (далее — Соглашение) определяет условия использования сервиса «Русин», доступного по адресу https://ruseen.ru, включая веб-версию, VK Mini App и API (далее — Сервис).',
            '1.2. Владелец и оператор Сервиса — Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278 (далее — Администрация). Контакт для поддержки и юридически значимых сообщений: contact@ruseen.ru.',
            '1.3. Соглашение является публичной офертой в соответствии со статьёй 437 Гражданского кодекса РФ. Начало использования Сервиса (просмотр, регистрация, вход через VK, формирование маршрута) означает акцепт оферты в соответствии со статьёй 438 Гражданского кодекса РФ. Если Пользователь не согласен с условиями, он обязан прекратить использование Сервиса.',
            '1.4. Соглашение действует совместно с Политикой конфиденциальности, Согласием на обработку данных и правилами отдельных функций Сервиса. Обработка персональных данных осуществляется в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных».',
          ],
        },
        {
          type: 'list',
          heading: '2. Термины',
          items: [
            'Пользователь — физическое лицо, использующее Сервис.',
            'Сервис — программный комплекс и веб-приложение «Русин» на ruseen.ru, включая VK Mini App и API.',
            'Контент — тексты, маршруты, подборки, изображения и иные материалы Сервиса.',
            'ИИ-помощник — функция генерации ответов и маршрутов на основе GigaChat API и локальных шаблонов.',
            'Партнёр — третье лицо, предоставляющее билеты, гостиницы, события или иные услуги (в том числе Туту, Travelpayouts и их контрагенты).',
            'Личный кабинет — учётная запись Пользователя, создаваемая при входе через VK ID/VK Mini App или по email.',
          ],
        },
        {
          type: 'text',
          heading: '3. Предмет и функции Сервиса',
          paragraphs: [
            '3.1. Сервис предоставляет справочно-информационные и рекомендательные возможности: подбор направлений, генерацию маршрутов, поиск и сравнение билетов, гостиниц и событий, работу ИИ-помощника и сохранение избранного.',
            '3.2. Сервис не является туроператором, турагентом, перевозчиком, страховщиком, банком или платёжным агентом и не оказывает туристские услуги самостоятельно. Договоры на приобретение билетов, бронирование гостиниц и приобретение иных услуг заключаются Пользователем напрямую с Партнёрами.',
            '3.3. Сведения о билетах, гостиницах, событиях, ценах и наличии предложений носят информационный характер, не являются публичной офертой (статья 437 ГК РФ). Итоговые цена, состав услуги и условия определяются Партнёром на его сайте.',
            '3.4. Рекламные материалы размещаются с пометкой «Реклама» в соответствии с Федеральным законом от 13.03.2006 № 38-ФЗ «О рекламе». Партнёрские ссылки могут приносить Администрации вознаграждение.',
          ],
        },
        {
          type: 'text',
          heading: '4. Регистрация и доступ',
          paragraphs: [
            '4.1. Сервис доступен без регистрации: в этом случае параметры поездки, избранное и маршруты сохраняются в локальном хранилище устройства Пользователя.',
            '4.2. Для синхронизации данных между устройствами Пользователь может войти через VK ID/VK Mini App либо создать аккаунт по email. При входе через VK используются данные профиля, предоставленные VK; пароль VK Администрации недоступен.',
            '4.3. Пользователь обеспечивает конфиденциальность пароля и несёт ответственность за действия, совершённые в его аккаунте. Пользователь обязуется незамедлительно сообщить Администрации о несанкционированном доступе.',
            '4.4. Администрация вправе ограничить или приостановить доступ при нарушении Соглашения или законодательства РФ.',
          ],
        },
        {
          type: 'text',
          heading: '5. Возраст и дееспособность',
          paragraphs: [
            '5.1. Пользователь подтверждает, что достиг 18 лет либо использует Сервис с согласия законного представителя и обладает необходимой дееспособностью.',
            '5.2. Приобретение билетов, бронирование гостиниц и иные сделки с Партнёрами совершаются с учётом требований законодательства РФ, в том числе Закона РФ от 07.02.1992 № 2300-1 «О защите прав потребителей».',
            '5.3. Пользователь самостоятельно несёт ответственность за достоверность сообщённых им данных и последствия их недостоверности.',
          ],
        },
        {
          type: 'text',
          heading: '6. Права и обязанности Пользователя',
          paragraphs: [
            '6.1. Пользователь обязуется использовать Сервис законно, не нарушать права третьих лиц, не размещать вредоносный код, не обходить технические ограничения и не осуществлять массовый автоматизированный сбор данных без согласия Администрации.',
            '6.2. Пользователь вправе получать справочную информацию, сохранять избранное и маршруты, обращаться в поддержку и запрашивать удаление аккаунта и персональных данных по contact@ruseen.ru.',
          ],
        },
        {
          type: 'text',
          heading: '7. Права и обязанности Администрации',
          paragraphs: [
            '7.1. Администрация вправе изменять интерфейс и функционал Сервиса, приостанавливать его работу для обслуживания, подключать и отключать источники данных и партнёрские предложения.',
            '7.2. Администрация обязуется принимать разумные организационные и технические меры для защиты данных и поддержания работоспособности Сервиса, но не гарантирует отсутствие ошибок и перерывов.',
            '7.3. Администрация вправе направить Пользователю сервисные сообщения, связанные с работой Сервиса и безопасностью аккаунта.',
          ],
        },
        {
          type: 'text',
          heading: '8. Интеллектуальная собственность',
          paragraphs: [
            '8.1. Программный код, дизайн, тексты, база подборок и иные элементы Сервиса принадлежат Администрации или используются на законных основаниях.',
            '8.2. Материалы открытых источников (Wikidata, Wikimedia Commons, OpenStreetMap и др.) используются на условиях соответствующих лицензий, сведения о которых приведены в разделе «Лицензии и источники данных».',
            '8.3. Запрещается копировать, изменять, распространять Контент и элементы Сервиса без письменного согласия Администрации, за исключением личного некоммерческого использования и случаев, прямо предусмотренных лицензиями и законодательством РФ.',
          ],
        },
        {
          type: 'text',
          heading: '9. ИИ-помощник',
          paragraphs: [
            '9.1. Ответы GigaChat и сгенерированные маршруты носят рекомендательный характер, могут содержать неточности и не гарантируют актуальность цен, расписаний, часов работы и доступности объектов.',
            '9.2. ИИ-помощник не оказывает юридических, медицинских, финансовых и иных профессиональных консультаций. Решения о поездке, покупках и бронировании Пользователь принимает самостоятельно.',
            '9.3. Текст запроса и параметры поездки могут передаваться в GigaChat API в объёме, необходимом для формирования ответа. Запрещается отправлять в запросах пароли, платёжные данные, персональные данные третьих лиц и иные секреты.',
          ],
        },
        {
          type: 'text',
          heading: '10. Ответственность',
          paragraphs: [
            '10.1. Сервис предоставляется «как есть». Администрация не гарантирует бесперебойную работу, отсутствие ошибок и соответствие ожиданиям Пользователя.',
            '10.2. Администрация не отвечает за действия и бездействие Партнёров, доступность их сайтов, установленные ими цены, сборы, правила возврата, задержки и отмены рейсов, а также за убытки, возникшие вследствие использования рекомендаций, кроме случаев, предусмотренных законодательством РФ.',
            '10.3. Пользователь самостоятельно проверяет информацию о билетах, гостиницах, событиях и условиях Партнёра до оплаты.',
            '10.4. Ответственность сторон определяется законодательством РФ. Ничто в Соглашении не ограничивает права Пользователя-потребителя, установленные законодательством РФ.',
          ],
        },
        {
          type: 'text',
          heading: '11. Персональные данные',
          paragraphs: [
            '11.1. Обработка персональных данных осуществляется в соответствии с 152-ФЗ, Политикой конфиденциальности и Согласием на обработку данных, размещёнными в разделе «Правовая информация и соглашения».',
            '11.2. Пользователь вправе отозвать согласие на обработку персональных данных, направив обращение на contact@ruseen.ru. Отзыв согласия может повлечь прекращение синхронизации и работы отдельных функций.',
            '11.3. В зависимости от использования Сервиса данные могут храниться локально в localStorage устройства (ключ rusin-app-state-v1) и/или на сервере Администрации (SQLite, api.ruseen.ru).',
          ],
        },
        {
          type: 'text',
          heading: '12. Разрешение споров и применимое право',
          paragraphs: [
            '12.1. Соглашение регулируется законодательством Российской Федерации.',
            '12.2. Споры разрешаются путём переговоров. Досудебная претензия направляется на contact@ruseen.ru; срок ответа — 30 календарных дней с даты её получения.',
            '12.3. При недостижении согласия спор передаётся в суд в соответствии с законодательством РФ. Потребители вправе обращаться в суд по своему месту жительства, месту пребывания или месту нахождения ответчика, а также по месту заключения или исполнения договора в соответствии со статьёй 17 Закона РФ «О защите прав потребителей».',
          ],
        },
        {
          type: 'text',
          heading: '13. Изменение Соглашения и заключительные положения',
          paragraphs: [
            '13.1. Администрация вправе изменять Соглашение. Новая редакция публикуется в Сервисе и вступает в силу с момента размещения, если иное не указано в ней. Продолжение использования Сервиса после публикации означает согласие с изменениями.',
            '13.2. Если отдельное положение Соглашения будет признано недействительным, это не влечёт недействительности остальных положений.',
            '13.3. Редакция Соглашения: 25.12.2026.',
            '13.4. Реквизиты Администрации: Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278. Сайт: https://ruseen.ru. Email: contact@ruseen.ru.',
          ],
        },
      ]),
      doc('privacy-policy', 'Политика конфиденциальности и обработки персональных данных (152-ФЗ)', [
        {
          type: 'text',
          heading: '1. Общие положения',
          paragraphs: [
            '1.1. Настоящая Политика определяет порядок обработки и меры по защите персональных данных Пользователей в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных» (далее — 152-ФЗ).',
            '1.2. Оператором персональных данных является Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278 (далее — Оператор).',
            '1.3. Политика применяется к данным, обрабатываемым на сайте https://ruseen.ru, в VK Mini App и через API api.ruseen.ru.',
            '1.4. Использование Сервиса, регистрация, вход через VK ID/VK Mini App или по email, а также направление обращения означают согласие Пользователя с Политикой и обработку его данных на описанных условиях.',
            '1.5. Политика является общедоступным документом и размещается в разделе «Документация» Сервиса.',
          ],
        },
        {
          type: 'list',
          heading: '2. Категории обрабатываемых персональных данных',
          items: [
            'Параметры поездки: город или направление, даты, количество пассажиров и гостей, бюджет, интересы, выбранные фильтры.',
            'Данные профиля VK при использовании VK Mini App: имя, аватар, идентификатор VK; пароль VK Оператору недоступен.',
            'Данные аккаунта по email: адрес электронной почты и хеш пароля.',
            'Сохранённые элементы: избранное, сохранённые маршруты, история запросов к ИИ-помощнику и обращения в поддержку.',
            'Технические данные: IP-адрес, сведения о браузере и устройстве, cookie, данные localStorage (в том числе ключ rusin-app-state-v1), дата и время использования.',
            'Контактные данные и содержание обращений, направленных в поддержку.',
          ],
        },
        {
          type: 'text',
          paragraphs: [
            'Оператор не собирает специальные категории персональных данных (расовую и национальную принадлежность, политические взгляды, религиозные или философские убеждения, состояние здоровья, интимную жизнь) и биометрические персональные данные. Оператор не собирает и не хранит данные банковских карт и платёжные реквизиты: оплата осуществляется на стороне Партнёров.',
          ],
        },
        {
          type: 'list',
          heading: '3. Цели обработки',
          items: [
            'Предоставление функционала Сервиса: подбор направлений, генерация маршрутов, поиск билетов, гостиниц и событий.',
            'Синхронизация параметров поездки, избранного и маршрутов между устройствами при наличии аккаунта.',
            'Обработка запросов ИИ-помощника и формирование рекомендаций.',
            'Показ партнёрских предложений и рекламных материалов с соблюдением требований 38-ФЗ.',
            'Обеспечение безопасности, предотвращение злоупотреблений и техническая поддержка.',
            'Направление ответов на обращения Пользователей.',
            'Исполнение требований законодательства РФ.',
          ],
        },
        {
          type: 'text',
          heading: '4. Правовые основания обработки',
          paragraphs: [
            '4.1. Обработка осуществляется на основании Федерального закона № 152-ФЗ, иных нормативных правовых актов РФ.',
            '4.2. Правовые основания: согласие субъекта персональных данных (пункт 1 части 1 статьи 6 152-ФЗ); исполнение договора или оказание услуги (пункт 5 части 1 статьи 6 152-ФЗ); законные интересы Оператора при условии соблюдения прав субъекта (пункт 7 части 1 статьи 6 152-ФЗ); исполнение обязанностей, возложенных законодательством РФ.',
            '4.3. Согласие выражается путём совершения конклюдентных действий: использование Сервиса, регистрация, вход через VK или email, проставление отметки о согласии в интерфейсе.',
          ],
        },
        {
          type: 'text',
          heading: '5. Порядок и условия обработки',
          paragraphs: [
            '5.1. Оператор осуществляет сбор, запись, систематизацию, накопление, хранение, уточнение (обновление, изменение), извлечение, использование, передачу (предоставление, доступ), обезличивание, блокирование, удаление и уничтожение персональных данных с использованием средств автоматизации и без их использования.',
            '5.2. Данные хранятся локально в localStorage устройства Пользователя (ключ rusin-app-state-v1) и/или на сервере Оператора (SQLite на api.ruseen.ru). Пароли хранятся в виде хешей; секреты и ключи API хранятся только на сервере.',
            '5.3. Срок хранения — до достижения целей обработки, удаления аккаунта либо отзыва согласия. При отзыве согласия данные удаляются или обезличиваются в срок не более 30 дней, если иное не предусмотрено законодательством РФ.',
            '5.4. Оператор не продаёт персональные данные. Передача третьим лицам осуществляется в объёме, необходимом для работы выбранных функций: в GigaChat API — текст запроса и параметры поездки при использовании ИИ-помощника; Партнёрам — при переходе по ссылкам и оформлении на их сайтах; уполномоченным государственным органам — по требованию, предусмотренному законодательством РФ.',
            '5.5. Передача запроса в GigaChat API может осуществляться с использованием инфраструктуры, расположенной за пределами РФ; используя ИИ-помощника, Пользователь соглашается с такой передачей в объёме запроса.',
          ],
        },
        {
          type: 'text',
          heading: '6. Cookies и локальное хранилище',
          paragraphs: [
            '6.1. Сервис использует технические cookie и localStorage, необходимые для работы интерфейса, сохранения параметров поездки, избранного, маршрутов, факта согласия с использованием cookie (ключ rusin-cookie-notice-accepted-v1) и факта принятия уведомления о ценах и ответственности (ключ rusin-offers-notice-accepted-v1).',
            '6.2. Пользователь может отключить или очистить cookie и localStorage в настройках браузера или устройства. Это может ограничить работу отдельных функций, включая сохранение данных без авторизации.',
          ],
        },
        {
          type: 'list',
          heading: '7. Права субъекта персональных данных',
          items: [
            'Получать сведения об обработке своих персональных данных (статья 14 152-ФЗ).',
            'Требовать уточнения, блокирования или уничтожения данных, если они неполные, устаревшие, неточные, незаконно полученные или не являются необходимыми для целей обработки.',
            'Отозвать согласие на обработку персональных данных.',
            'Обжаловать действия или бездействие Оператора в Роскомнадзоре или в суде.',
          ],
        },
        {
          type: 'text',
          paragraphs: [
            'Запрос направляется на contact@ruseen.ru с указанием сведений, позволяющих идентифицировать Пользователя, и сути требования. Ответ предоставляется в течение 10 рабочих дней с даты получения запроса (часть 1 статьи 20 152-ФЗ); срок может быть продлён не более чем на 5 рабочих дней с уведомлением Пользователя.',
          ],
        },
        {
          type: 'text',
          heading: '8. Меры по защите данных',
          paragraphs: [
            'Оператор принимает правовые, организационные и технические меры, предусмотренные статьями 18.1 и 19 152-ФЗ: ограничивает доступ к данным, использует HTTPS, хеширование паролей, резервное копирование и хранение секретов на сервере. Доступ к персональным данным имеют только уполномоченные лица.',
          ],
        },
        {
          type: 'text',
          heading: '9. Изменение Политики и сведения об Операторе',
          paragraphs: [
            '9.1. Оператор вправе изменять Политику. Новая редакция публикуется в Сервисе и вступает в силу с момента размещения. Редакция от 25.12.2026.',
            '9.2. Оператор: Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278. Сайт: https://ruseen.ru. Email: contact@ruseen.ru.',
          ],
        },
      ]),
      doc('vk-auth', 'Условия авторизации и синхронизации через VK ID / VK Mini App', [
        {
          type: 'text',
          heading: '1. Авторизация в VK Mini App',
          paragraphs: [
            'В VK Mini App приложение получает launch-параметры VK и инициализируется через VK Bridge. Для отображения имени и аватара запрашивается профиль VK; пароль VK приложению недоступен.',
            'Идентификатор VK используется для создания и обслуживания учётной записи в Сервисе. Одновременно применяются правила и политика VK, размещённые на платформе VK.',
          ],
        },
        {
          type: 'text',
          heading: '2. Аккаунт по email и синхронизация',
          paragraphs: [
            'При регистрации по email сохраняются адрес электронной почты и хеш пароля. Пароль в открытом виде не хранится.',
            'При использовании серверного аккаунта параметры поездки, избранное и сохранённые маршруты синхронизируются через API приложения api.ruseen.ru. Без авторизации данные остаются в локальном хранилище устройства (localStorage, ключ rusin-app-state-v1).',
            'Персональные данные обрабатываются в соответствии с Политикой конфиденциальности и 152-ФЗ.',
          ],
        },
        {
          type: 'text',
          heading: '3. Выход и удаление данных',
          paragraphs: [
            'Выход из аккаунта прекращает синхронизацию на этом устройстве. Данные, сохранённые локально, продолжают использоваться приложением до их очистки Пользователем.',
            'Пользователь вправе запросить удаление аккаунта и персональных данных, направив обращение на contact@ruseen.ru. Данные удаляются или обезличиваются в срок не более 30 дней, если иное не предусмотрено законодательством РФ.',
          ],
        },
        {
          type: 'text',
          heading: '4. Оператор',
          paragraphs: [
            'Оператор Сервиса: Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278. Контакт: contact@ruseen.ru.',
          ],
        },
      ]),
      doc('local-storage-consent', 'Согласие на обработку данных и использование локального хранилища устройства', [
        {
          type: 'text',
          heading: '1. Согласие на обработку персональных данных',
          paragraphs: [
            'Пользователь даёт согласие Индивидуальному предпринимателю Моисееву Арсению Александровичу (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278 (далее — Оператор), на обработку своих персональных данных в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных» и Политикой конфиденциальности.',
          ],
        },
        {
          type: 'list',
          heading: '2. Перечень данных, целей и действий',
          items: [
            'Данные: параметры поездки (направление, даты, количество пассажиров и гостей, бюджет, интересы, фильтры); данные профиля VK (имя, аватар, идентификатор) или email и хеш пароля; избранное, маршруты и история запросов к ИИ-помощнику; технические данные (IP-адрес, браузер, устройство, cookie, localStorage); контактные данные и содержание обращений.',
            'Цели: предоставление функций Сервиса, синхронизация между устройствами, формирование рекомендаций и маршрутов, обработка запросов ИИ-помощника, показ партнёрских предложений, обеспечение безопасности, поддержка и исполнение требований законодательства РФ.',
            'Действия с данными: сбор, запись, систематизация, накопление, хранение, уточнение, извлечение, использование, передача (предоставление, доступ), обезличивание, блокирование, удаление, уничтожение.',
            'Срок действия согласия — до достижения целей обработки либо до отзыва согласия Пользователем.',
          ],
        },
        {
          type: 'text',
          heading: '3. Локальное хранилище устройства',
          paragraphs: [
            'Для работы Сервиса используются localStorage и технические cookie. В localStorage (ключ rusin-app-state-v1) сохраняются параметры поездки, избранное, сохранённые маршруты и офлайн-копии данных; ключ rusin-cookie-notice-accepted-v1 хранит факт согласия с использованием cookie, а ключ rusin-offers-notice-accepted-v1 — факт принятия уведомления о ценах и ответственности.',
            'Локальные данные хранятся на устройстве Пользователя до их очистки в браузере, выхода из аккаунта или удаления приложения. Пользователь может отключить или очистить локальное хранилище в настройках браузера или устройства; часть функций при этом может стать недоступной.',
          ],
        },
        {
          type: 'text',
          heading: '4. Отзыв согласия и права Пользователя',
          paragraphs: [
            'Согласие может быть отозвано в любой момент путём направления обращения на contact@ruseen.ru. Отзыв согласия не влияет на законность обработки, осуществлённой до его получения. Оператор удаляет или обезличивает данные в срок не более 30 дней, если иное не предусмотрено законодательством РФ.',
            'Пользователь имеет права, предусмотренные статьями 14–17 152-ФЗ, включая получение сведений об обработке, уточнение, блокирование или уничтожение данных и обжалование действий Оператора в Роскомнадзоре или суде.',
          ],
        },
        {
          type: 'text',
          heading: '5. Оператор',
          paragraphs: [
            'Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278. Адрес сайта: https://ruseen.ru. Email: contact@ruseen.ru.',
          ],
        },
      ]),
      doc('ai-assistant-rules', 'Правила использования ИИ-помощника', [
        {
          type: 'text',
          heading: '1. Общие положения',
          paragraphs: [
            'ИИ-помощник Сервиса «Русин» формирует ответы и рекомендации с использованием GigaChat API и локальных шаблонов. Ответы носят рекомендательный и информационный характер.',
          ],
        },
        {
          type: 'text',
          heading: '2. Рекомендательный характер ответов',
          paragraphs: [
            'Ответы GigaChat и сгенерированные маршруты могут содержать неточности. Проверяйте часы работы, стоимость билетов, адреса и доступность объектов перед поездкой.',
            'ИИ-помощник не является юридической, медицинской или финансовой консультацией. Решения о поездке, покупках и бронировании принимайте самостоятельно.',
          ],
        },
        {
          type: 'text',
          heading: '3. Передача запросов и ограничения',
          paragraphs: [
            'Запросы к ИИ-помощнику могут передаваться в GigaChat API в объёме, необходимом для ответа. Не отправляйте в запросах пароли, платёжные данные, персональные данные третьих лиц и другие секреты.',
            'Запрещается использовать ИИ-помощника для создания противоправного контента, нарушения прав третьих лиц и обхода технических ограничений Сервиса.',
          ],
        },
        {
          type: 'text',
          heading: '4. Ответственность и Оператор',
          paragraphs: [
            'Оператор не несёт ответственности за решения, принятые на основании рекомендаций ИИ-помощника, кроме случаев, предусмотренных законодательством РФ.',
            'Оператор: Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278. Контакт: contact@ruseen.ru.',
          ],
        },
      ]),
      doc('tickets-offer', 'Условия приобретения билетов / оферта и правила возврата', [
        {
          type: 'text',
          heading: '1. Общие положения',
          paragraphs: [
            'Сервис «Русин» (ruseen.ru) является информационным сервисом и не выступает туроператором, турагентом, перевозчиком, продавцом или платёжным агентом.',
            'Сведения о билетах, гостиницах, событиях и ценах, отображаемые в Сервисе, носят справочный характер и не являются публичной офертой в смысле статьи 437 ГК РФ. Актуальные цена, состав услуги и условия определяются Партнёром.',
            'Оператор Сервиса: Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278.',
          ],
        },
        {
          type: 'text',
          heading: '2. Приобретение билетов и услуг',
          paragraphs: [
            'Оформление, оплата и получение билетов, гостиничных и иных услуг осуществляются на сайтах Партнёров (в том числе Туту и Travelpayouts) по их офертам и правилам. Договор заключается непосредственно между Пользователем и Партнёром.',
            'Сервис не получает оплату, не хранит данные банковских карт и платёжные реквизиты. Цены, сборы и наличие предложений могут отличаться от отображаемых в Сервисе.',
          ],
        },
        {
          type: 'text',
          heading: '3. Возврат, обмен и отмена',
          paragraphs: [
            'Условия возврата, обмена и отмены билетов и услуг определяются правилами Партнёра и законодательством РФ, включая Закон РФ от 07.02.1992 № 2300-1 «О защите прав потребителей» и Воздушный кодекс РФ для воздушных перевозок.',
            'Заявление о возврате или изменении направляется Партнёру или перевозчику. Оператор не является стороной сделки и не осуществляет возвраты денежных средств, но может оказать справочную поддержку по contact@ruseen.ru.',
          ],
        },
        {
          type: 'text',
          heading: '4. Ответственность',
          paragraphs: [
            'Оператор не отвечает за действия или бездействие Партнёров, доступность их сайтов, достоверность предоставленных ими сведений, задержки, отмены рейсов и иные обстоятельства, возникшие по вине Партнёров, кроме случаев, предусмотренных законодательством РФ.',
            'Пользователь самостоятельно проверяет информацию о билете, гостинице, событии и условиях Партнёра до оплаты.',
          ],
        },
        {
          type: 'text',
          heading: '5. Реклама и партнёрские ссылки',
          paragraphs: [
            'Рекламные материалы размещаются с пометкой «Реклама» в соответствии с 38-ФЗ. Переход по партнёрским ссылкам может приносить Оператору вознаграждение; это не изменяет цену и условия, установленные Партнёром, если иное прямо не указано Партнёром.',
          ],
        },
        {
          type: 'text',
          heading: '6. Контакты Оператора',
          paragraphs: [
            'Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278. Сайт: https://ruseen.ru. Email: contact@ruseen.ru.',
          ],
        },
      ]),
      doc('notifications-rules', 'Правила уведомлений', [
        {
          type: 'text',
          heading: '1. Уведомления в приложении',
          paragraphs: [
            'В приложении есть раздел уведомлений (иконка колокольчика). Сейчас push-рассылки не подключены: здесь могут отображаться только информационные сообщения о новых маршрутах и партнёрских предложениях.',
          ],
        },
        {
          type: 'text',
          heading: '2. Push-уведомления и рекламные рассылки',
          paragraphs: [
            'Push-уведомления и рекламные рассылки в настоящее время не осуществляются. При их подключении рассылка рекламы будет осуществляться только при наличии предварительного согласия Пользователя в соответствии с 38-ФЗ; сервисные сообщения о работе аккаунта и безопасности могут направляться без отдельного рекламного согласия.',
            'Отключить уведомления можно в настройках устройства или браузера, а также средствами VK Mini App. Отказ от рекламной рассылки можно направить на contact@ruseen.ru.',
          ],
        },
        {
          type: 'text',
          heading: '3. Оператор',
          paragraphs: [
            'Оператор Сервиса: Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор), ИНН 501906426308, ОГРНИП 324508100366278. Контакт: contact@ruseen.ru.',
          ],
        },
      ]),
      doc('contacts', 'Контакты поддержки и реквизиты оператора', [
        {
          type: 'text',
          paragraphs: [
            'Оператор и владелец приложения «Русин»: Индивидуальный предприниматель Моисеев Арсений Александрович (должность — директор).',
            'ИНН: 501906426308. ОГРНИП: 324508100366278.',
            'Сайт: https://ruseen.ru. Поддержка, вопросы по персональным данным и юридически значимые сообщения: contact@ruseen.ru.',
            'Реклама. Индивидуальный предприниматель Моисеев Арсений Александрович, ИНН: 501906426308.',
            'Документы раздела «Правовая информация и соглашения» действуют в редакции от 25.12.2026.',
          ],
        },
      ]),
    ],
  },
  {
    id: 'licenses',
    title: 'Лицензии и источники данных',
    icon: BookOpen,
    docs: [
      doc('open-sources', 'Реестр открытых источников', [
        {
          type: 'list',
          heading: 'Используемые источники',
          items: [
            'Wikidata — объекты, координаты и изображения (свойство P18).',
            'Wikimedia Commons — фотографии и сведения об их лицензиях.',
            'Госкаталог Музейного фонда РФ (goskatalog) — данные музеев.',
            'OpenStreetMap / Nominatim — места, если Wikidata недоступен.',
            'ЕГРОКН — объекты культурного наследия при наличии выгрузки.',
            'Culture.RU и PRO.Культура.РФ — события при наличии доступа.',
            'Туту и Travelpayouts — билеты, направления и отели в рамках партнёрских интеграций.',
            'GigaChat API — генерация маршрутов и обогащение карточек.',
          ],
        },
        {
          type: 'text',
          paragraphs: [
            'Часть источников может быть отключена при отсутствии ключей или доступа. В интерфейсе показываются только фактически полученные данные и честные пометки об их отсутствии.',
          ],
        },
      ]),
      doc('photo-licenses', 'Лицензии на фотографии и контент', [
        {
          type: 'text',
          paragraphs: [
            'Фотографии городов загружены с Wikimedia Commons и используются по лицензиям Public Domain, CC0, CC BY и CC BY-SA с указанием авторов.',
          ],
        },
        {
          type: 'photoCredits',
          heading: 'Фотографии городов',
          outro: 'Фотографии отелей предоставлены сервисом Туту. Фотографии мест, полученные через Wikidata P18, используют лицензии Wikimedia Commons; автор и лицензия указаны в детальной карточке места.',
        },
      ]),
      doc('open-software', 'Сведения об открытом ПО и библиотеках', [
        {
          type: 'list',
          heading: 'Основные библиотеки',
          items: [
            'React и React DOM — интерфейс приложения.',
            'Vite и TypeScript — сборка и проверка типов.',
            'Express — API-сервер.',
            'lucide-react — иконки интерфейса.',
            'VK Bridge и VKUI — интеграция с VK Mini App.',
            'Fontsource: Unbounded, Montserrat, Geologica — шрифты.',
            'bcryptjs, cors, dotenv — серверные утилиты.',
          ],
        },
        {
          type: 'text',
          paragraphs: [
            'Библиотеки распространяются по открытым лицензиям (MIT, ISC, SIL OFL и другим); актуальные условия указаны в лицензиях соответствующих пакетов.',
          ],
        },
      ]),
      doc('ai-services', 'Правила использования ИИ-сервисов (GigaChat API)', [
        {
          type: 'text',
          paragraphs: [
            'GigaChat API используется на сервере приложения для генерации маршрутов, ответов «Русин AI» и обогащения карточек бюджетом и длительностью.',
            'Ключи доступа хранятся только на сервере и не передаются в клиент. Без настроенных ключей приложение использует локальные шаблоны и фолбэки.',
            'Ответы GigaChat носят рекомендательный характер; проверяйте фактические данные перед поездкой.',
          ],
        },
      ]),
    ],
  },
  {
    id: 'help',
    title: 'Справка и пользовательская документация',
    icon: Compass,
    docs: [
      doc('user-guide', 'Руководство пользователя', [
        {
          type: 'list',
          heading: 'Основные действия',
          items: [
            'Выберите город в шапке главного экрана.',
            'Ищите города, места, события и билеты через поиск или фильтры категорий.',
            'Включите режим «Русин AI», чтобы задать вопрос о путешествии; повторное нажатие возвращает обычный поиск.',
            'Пройдите мастер планирования: город и даты, интересы, темп, бюджет и пожелания.',
            'Выберите жильё и билеты на экране предложений.',
            'Свайпните кнопку «Сгенерировать маршрут» вправо до конца.',
            'В плане по дням переключайте даты кнопками под заголовком «План на N дней»; по умолчанию открыт первый день.',
          ],
        },
        {
          type: 'text',
          paragraphs: [
            'Сохранённые маршруты доступны в профиле в разделе «Мои маршруты», избранные места — в «Избранном». На экране маршрута можно сохранить план офлайн и поделиться им.',
          ],
        },
      ]),
      doc('faq', 'Частые вопросы (FAQ)', [
        {
          type: 'text',
          paragraphs: [
            'Почему цены на билеты и отели иногда не указаны? Данные приходят из партнёрских сервисов; если источник недоступен или цена не подтверждена, приложение показывает «цена не подтверждена».',
            'Откуда берутся фотографии мест? Из Wikidata P18 и Wikimedia Commons с разрешёнными лицензиями. Если легального фото нет, показывается брендированный плейсхолдер.',
            'Почему маршрут ИИ может отличаться от реального расписания? GigaChat формирует рекомендацию; часы работы, цены и билеты проверяйте перед поездкой.',
            'Что хранится на устройстве? Настройки поездки, избранное, сохранённые маршруты, офлайн-план и служебные данные интерфейса.',
            'Можно ли пользоваться без входа? Да, основные функции и локальное сохранение доступны без аккаунта; вход нужен для синхронизации.',
          ],
        },
      ]),
      doc('data-storage', 'Политика хранения данных', [
        {
          type: 'text',
          heading: 'На устройстве',
          paragraphs: [
            'В localStorage хранится состояние приложения (ключ rusin-app-state-v1): параметры поездки, избранное, сохранённые маршруты, активный маршрут и настройки интерфейса, а также офлайн-копии маршрутов.',
          ],
        },
        {
          type: 'text',
          heading: 'В аккаунте',
          paragraphs: [
            'При входе параметры поездки, избранное и маршруты синхронизируются с сервером приложения. На сервере данные хранятся в SQLite; для авторизованных пользователей хранятся email и хеш пароля.',
            'Данные банковских карт приложение не собирает и не хранит. Очистить локальные данные можно очисткой данных сайта или приложения; серверные данные удаляются по запросу в поддержку.',
          ],
        },
      ]),
      doc('moderation', 'Правила модерации пользовательского контента', [
        {
          type: 'text',
          paragraphs: [
            'Сохранённые маршруты и избранное сейчас являются личными данными пользователя и не публикуются в общем доступе. Публикация маршрутов и пользовательский контент в приложении не предусмотрены.',
            'Если функции публикации появятся, правила модерации будут опубликованы в этом разделе.',
          ],
        },
      ]),
    ],
  },
]

function findDocumentationDoc(id: string) {
  for (const group of DOCUMENTATION_GROUPS) {
    const found = group.docs.find((item) => item.id === id)
    if (found) return { group, doc: found }
  }
  return null
}

function DocumentationPage({ onBack }: { onBack: () => void }) {
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null)
  const pageRef = useRef<HTMLElement | null>(null)
  const selected = selectedDocId ? findDocumentationDoc(selectedDocId) : null
  const selectedDoc = selected?.doc ?? null
  const selectedGroupTitle = selected?.group.title ?? ''

  useEffect(() => {
    pageRef.current?.scrollTo({ top: 0, behavior: 'auto' })
  }, [selectedDocId])

  return (
    <main className="page documentation-page" ref={pageRef}>
      <header className="routes-header documentation-header">
        <button
          className="icon-button"
          type="button"
          onClick={() => {
            if (selectedDocId) setSelectedDocId(null)
            else onBack()
          }}
          aria-label={selectedDocId ? 'К списку документов' : 'Назад к профилю'}
        >
          <ArrowLeft size={22} />
        </button>
        <span>Документация</span>
        <div className="profile-header-icon" aria-hidden="true"><BookOpen size={20} /></div>
      </header>

      {selectedDoc ? (
        <article className="doc-detail">
          <button className="doc-detail-back" type="button" onClick={() => setSelectedDocId(null)}>
            <ArrowLeft size={14} /> К списку документов
          </button>
          <span className="doc-detail-category">{selectedGroupTitle}</span>
          <h1>{selectedDoc.title}</h1>
          <div className="doc-detail-meta">Версия {selectedDoc.version} · обновлено {selectedDoc.updated}</div>
          {selectedDoc.blocks ? (
            <div className="doc-detail-body">
              {selectedDoc.blocks.map((block, index) => (
                <section className="doc-block" key={`${selectedDoc.id}-${index}`}>
                  {block.heading && <h3>{block.heading}</h3>}
                  {block.type === 'text' && block.paragraphs.map((paragraph, paragraphIndex) => (
                    <p key={paragraphIndex}>{paragraph}</p>
                  ))}
                  {block.type === 'list' && (
                    <ul>
                      {block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}
                    </ul>
                  )}
                  {block.type === 'photoCredits' && (
                    <>
                      {block.intro && <p>{block.intro}</p>}
                      <ul className="doc-credits">
                        {CITY_PHOTO_LIST.map((photo) => (
                          <li key={photo.city}>
                            <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer">{photo.city}</a>
                            {' — '}{photo.author},{' '}
                            <a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer">{photo.license}</a>
                          </li>
                        ))}
                      </ul>
                      {block.outro && <p>{block.outro}</p>}
                    </>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className="doc-placeholder">
              Раздел в подготовке
              <span>Документ появится в одном из ближайших обновлений.</span>
            </div>
          )}
        </article>
      ) : (
        <>
          <p className="documentation-intro">Соглашения, лицензии и материалы проекта. Выберите документ, чтобы открыть его.</p>
          <div className="doc-groups">
            {DOCUMENTATION_GROUPS.map((group) => {
              const GroupIcon = group.icon
              return (
                <section className="doc-group" key={group.id}>
                  <div className="doc-group-heading">
                    <span className="doc-group-icon"><GroupIcon size={16} /></span>
                    <h2>{group.title}</h2>
                  </div>
                  <div className="doc-list">
                    {group.docs.map((item) => (
                      <button className="doc-row" type="button" key={item.id} onClick={() => setSelectedDocId(item.id)}>
                        <span className="doc-row-copy">
                          <strong>{item.title}</strong>
                          <small>{item.placeholder ? 'Раздел в подготовке' : `Версия ${item.version} · обновлено ${item.updated}`}</small>
                        </span>
                        <ArrowRight size={16} />
                      </button>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        </>
      )}
    </main>
  )
}

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [cookieNoticeAccepted, setCookieNoticeAccepted] = useState(() => {
    try {
      return window.localStorage.getItem(COOKIE_NOTICE_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [appState, setAppState] = useState<AppState>(loadAppState)
  const [itineraryOrigin, setItineraryOrigin] = useState<Screen>('offers')
  const [backendAvailable, setBackendAvailable] = useState(false)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [authMessage, setAuthMessage] = useState<string | null>(null)
  const [partners, setPartners] = useState<Partner[]>([])
  const [offers, setOffers] = useState<OffersPayload | null>(null)
  const [offersLoading, setOffersLoading] = useState(false)
  const offersCacheRef = useRef<{ key: string; data: OffersPayload } | null>(null)
  const generationRunRef = useRef(0)
  const [vkUser, setVkUser] = useState<VkUser | null>(null)
  const activeTrip = appState.trips.find((trip) => trip.id === appState.activeTripId)
  const offerCards = useMemo(() => buildOfferCards(offers, appState.preferences), [offers, appState.preferences])
  const showBottomNav = ['home', 'routes', 'itinerary', 'favorites', 'profile', 'documentation'].includes(screen)
  const activeNavScreen = screen === 'itinerary' ? 'wizard' : screen === 'documentation' ? 'profile' : screen

  useEffect(() => {
    saveAppState(appState)
  }, [appState])

  useEffect(() => {
    if (!backendAvailable || !userEmail) return
    const timeoutId = window.setTimeout(() => {
      void savePreferences(appState.preferences)
    }, 500)
    return () => window.clearTimeout(timeoutId)
  }, [appState.preferences, backendAvailable, userEmail])

  useEffect(() => {
    let cancelled = false
    void getVkUserInfo().then((user) => {
      if (!cancelled) setVkUser(user)
    })

    const initializeBackend = async () => {
      const available = await checkApi()
      if (cancelled) return
      setBackendAvailable(available)
      const partnerResult = await getPartners()
      if (!cancelled && partnerResult.data?.partners) {
        setPartners(partnerResult.data.partners)
      }
      if (!available) return

      const currentUser = await getCurrentUser()
      if (cancelled) return
      if (currentUser.data?.user) {
        setUserEmail(currentUser.data.user.email)
        const serverState = await loadServerState()
        if (cancelled) return
        setAppState((current) => mergeServerState(
          current,
          serverState.preferences.data?.preferences ?? null,
          serverState.favorites.data?.favorites ?? null,
          serverState.trips.data?.trips ?? null,
        ))
      }
    }

    initializeBackend()
    return () => {
      cancelled = true
    }
  }, [])

  const acceptCookieNotice = () => {
    setCookieNoticeAccepted(true)
    try {
      window.localStorage.setItem(COOKIE_NOTICE_STORAGE_KEY, '1')
    } catch {
      // localStorage may be unavailable
    }
  }

  const startPlanning = () => {
    setAppState((current) => ({ ...current, selections: initialOfferSelections }))
    setScreen('wizard')
  }

  const openOffers = () => {
    offersCacheRef.current = null
    setOffers(null)
    setOffersLoading(true)
    setScreen('offers')
  }

  const toggleFavorite = (category: FavoriteItem['category'], title: string) => {
    setAppState((current) => {
      const exists = current.favorites.some((favorite) =>
        favorite.category === category && favorite.title === title,
      )
      if (backendAvailable) {
        void saveFavorite({ category, title }, exists)
      }
      return {
        ...current,
        favorites: exists
          ? current.favorites.filter((favorite) =>
            favorite.category !== category || favorite.title !== title,
          )
          : [...current.favorites, { category, title }],
      }
    })
  }

  const generateTrip = () => {
    const { selections, preferences } = appState
    if (!selections.hotel || !selections.ticket) return

    const trip: SavedTrip = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      preferences: {
        ...preferences,
        interests: [...preferences.interests],
        transportModes: [...preferences.transportModes],
      },
      selections: { ...selections },
    }

    const runId = generationRunRef.current + 1
    generationRunRef.current = runId
    setItineraryOrigin('offers')
    setScreen('generating')

    const finish = (generatedRoute?: SavedTrip['generatedRoute']) => {
      if (generationRunRef.current !== runId) return
      const finalTrip: SavedTrip = generatedRoute ? { ...trip, generatedRoute } : trip
      setAppState((current) => ({
        ...current,
        trips: [finalTrip, ...current.trips],
        activeTripId: finalTrip.id,
      }))
      if (generatedRoute) void createTrip(finalTrip)
      setScreen('itinerary')
    }

    if (!backendAvailable) {
      window.setTimeout(() => finish(), 700)
      return
    }

    void generateItinerary(preferences, selections).then((result) => {
      finish(result.data?.generated)
    })
  }

  const cancelGeneration = () => {
    generationRunRef.current += 1
    setScreen('offers')
  }

  const handleAuth = async (mode: 'login' | 'register', email: string, password: string) => {
    setAuthMessage(null)
    const result = mode === 'login' ? await login(email, password) : await register(email, password)
    if (!result.data?.user) {
      setAuthMessage(result.error)
      return
    }

    setUserEmail(result.data.user.email)
    setAuthMessage(mode === 'login' ? 'Вход выполнен.' : 'Аккаунт создан.')
    const serverState = await loadServerState()
    setAppState((current) => mergeServerState(
      current,
      serverState.preferences.data?.preferences ?? null,
      serverState.favorites.data?.favorites ?? null,
      serverState.trips.data?.trips ?? null,
    ))
  }

  const handleLogout = async () => {
    await logout()
    setUserEmail(null)
    setAuthMessage('Вы вышли из аккаунта.')
  }

  const openTrip = (id: string) => {
    setAppState((current) => ({ ...current, activeTripId: id }))
    setItineraryOrigin('routes')
    setScreen('itinerary')
  }

  const handleSmartSearch = async (query: string, catalog: CatalogEntry[]): Promise<SmartSearchResponse> => {
    const normalizedQuery = normalizeSearchText(query)
    const detectedCity = catalog.find((entry) =>
      entry.kind === 'city' && normalizedQuery.includes(normalizeSearchText(entry.title)),
    )?.title || CITY_OPTIONS.find((cityName) =>
      normalizedQuery.includes(normalizeSearchText(cityName)),
    )
    const smartPreferences = {
      ...appState.preferences,
      city: detectedCity || appState.preferences.city,
      interests: [...appState.preferences.interests],
      transportModes: [...appState.preferences.transportModes],
    }

    if (smartPreferences.city !== appState.preferences.city) {
      setAppState((current) => ({
        ...current,
        preferences: smartPreferences,
      }))
    }

    const result = await requestSmartSearch({
      query,
      city: smartPreferences.city,
      catalog: catalog.slice(0, 80).map((entry) => ({
        title: entry.title,
        category: entry.category,
        description: entry.description,
        city: entry.city,
        tags: entry.tags.slice(0, 8),
        budget: entry.budget ?? null,
        duration: entry.duration ?? null,
      })),
    })

    if (result.data && typeof result.data.title === 'string' && typeof result.data.summary === 'string' && result.data.summary.trim()) {
      return {
        title: result.data.title,
        summary: result.data.summary,
        variants: Array.isArray(result.data.variants) ? result.data.variants : [],
        budget: result.data.budget ?? null,
        duration: result.data.duration ?? null,
        canPlan: result.data.canPlan !== false,
        insufficient: result.data.insufficient,
        offTopic: result.data.offTopic,
        source: result.data.source ?? 'ai',
      }
    }

    return buildLocalSmartResponse(query, smartPreferences.city, catalog)
  }

  useEffect(() => {
    if (screen !== 'offers') return
    const queryKey = JSON.stringify(appState.preferences)
    const cached = offersCacheRef.current
    if (cached && cached.key === queryKey) {
      setOffers(cached.data)
      setOffersLoading(false)
      return
    }
    let cancelled = false
    setOffersLoading(true)
    setOffers(null)
    const returnPreferences: TripPreferences = {
      ...appState.preferences,
      city: appState.preferences.origin,
      origin: appState.preferences.city,
      startDate: appState.preferences.endDate,
      endDate: appState.preferences.endDate,
    }
    void Promise.all([
      fetchOffers(appState.preferences),
      fetchOffers(returnPreferences),
    ]).then(([outboundResult, returnResult]) => {
      if (cancelled) return
      if (outboundResult.data) {
        const merged = mergeRoundTripOffers(outboundResult.data, returnResult.data ?? null)
        offersCacheRef.current = { key: queryKey, data: merged }
        setOffers(merged)
      }
      setOffersLoading(false)
    })
    return () => { cancelled = true }
  }, [screen, appState.preferences])

  const handlePartnerClick = async (
    partner: Partner,
    offerTitle: string,
    event: MouseEvent<HTMLAnchorElement>,
  ) => {
    event.preventDefault()
    void vkHaptic('light')
    void trackPartnerClick(partner.category, partner.name, offerTitle)
    if (partner.category === 'hotel') {
      if (isVkMiniApp()) {
        await openVkLink(HOTEL_PARTNER_URL)
        return
      }
      window.location.assign(HOTEL_PARTNER_URL)
      return
    }
    const searchResult = await getPartnerSearchUrl({
      category: partner.category,
      city: appState.preferences.city,
      startDate: appState.preferences.startDate,
      endDate: appState.preferences.endDate,
      offerTitle,
      origin: appState.preferences.origin || 'Москва',
    })
    const targetUrl = searchResult.data?.url || partner.url
    if (isVkMiniApp()) {
      await openVkLink(targetUrl)
      return
    }
    window.location.assign(targetUrl)
  }

  return (
    <div className={cookieNoticeAccepted ? 'app-shell' : 'app-shell has-cookie-notice'}>
      {screen === 'home' && (
        <HomePage
          onStart={startPlanning}
          favorites={appState.favorites}
          selectedCity={appState.preferences.city}
          onCityChange={(city) => setAppState((current) => ({
            ...current,
            preferences: { ...current.preferences, city },
          }))}
          onSmartSearch={handleSmartSearch}
          vkUser={vkUser}
          onToggleFavorite={(category, title) => toggleFavorite(category, title)}
        />
      )}
      {screen === 'wizard' && (
        <Wizard
          preferences={appState.preferences}
          onPreferencesChange={(update) => setAppState((current) => ({
            ...current,
            preferences: update(current.preferences),
          }))}
          onDone={openOffers}
          onBack={() => setScreen('home')}
        />
      )}
      {screen === 'offers' && (
        <OffersPage
          selections={appState.selections}
          favorites={appState.favorites}
          preferences={appState.preferences}
          partners={partners}
          offers={offers}
          offersLoading={offersLoading}
          onPartner={handlePartnerClick}
          onToggleFavorite={toggleFavorite}
          onSelect={(category, title) => setAppState((current) => ({
            ...current,
            selections: {
              ...current.selections,
              [category]: current.selections[category] === title ? null : title,
            },
          }))}
          onDone={generateTrip}
          onBack={() => setScreen('wizard')}
        />
      )}
      {screen === 'generating' && (
        <RouteGenerationScreen onCancel={cancelGeneration} />
      )}
      {screen === 'itinerary' && (activeTrip
        ? <ItineraryPage onBack={() => setScreen(itineraryOrigin)} trip={activeTrip} cards={offerCards} />
        : <main className="page itinerary-page">
          <p>Маршрут не найден. Создайте новый план поездки.</p>
          <button className="primary" type="button" onClick={startPlanning}>Создать маршрут</button>
        </main>)}
      {screen === 'routes' && (
        <RoutesPage
          trips={appState.trips}
          onOpen={openTrip}
          onBack={() => setScreen('home')}
          onProfile={() => setScreen('profile')}
          onNew={startPlanning}
        />
      )}
      {screen === 'favorites' && (
        <FavoritesPage
          cards={offerCards}
          favorites={appState.favorites}
          onRemove={(favorite) => toggleFavorite(favorite.category, favorite.title)}
          onSearch={startPlanning}
          onProfile={() => setScreen('profile')}
          onExplore={startPlanning}
        />
      )}
      {screen === 'profile' && (
        <ProfilePage
          onBack={() => setScreen('home')}
          onRoutes={() => setScreen('routes')}
          onFavorites={() => setScreen('favorites')}
          onDocs={() => setScreen('documentation')}
          routeCount={appState.trips.length}
          favoriteCount={appState.favorites.length}
          backendAvailable={backendAvailable}
          userEmail={userEmail}
          vkUser={vkUser}
          onAuth={handleAuth}
          onLogout={handleLogout}
          authMessage={authMessage}
        />
      )}
      {screen === 'documentation' && (
        <DocumentationPage onBack={() => setScreen('profile')} />
      )}
      {showBottomNav && <BottomNav
        active={activeNavScreen}
        onChange={(nextScreen) => nextScreen === 'wizard' ? startPlanning() : setScreen(nextScreen)}
      />}
      {!cookieNoticeAccepted && (
        <aside className="offers-notice cookie-notice" role="dialog" aria-label="Уведомление об использовании файлов cookie">
          <p>
            Сервис «Русин» использует файлы cookie и локальное хранилище для работы приложения и сохранения данных.
            Нажимая «Согласен», вы соглашаетесь с их использованием согласно Политике конфиденциальности и Согласию на обработку данных.
          </p>
          <button className="offers-notice-accept" type="button" onClick={acceptCookieNotice}>Согласен</button>
        </aside>
      )}
    </div>
  )
}

export default App
