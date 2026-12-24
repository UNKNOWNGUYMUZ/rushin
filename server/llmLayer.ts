import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import https from 'node:https'
import type { DataContext, StayOffer, TransportOffer, TripPreferencesInput } from './dataLayer.js'
import type { MlResult, PlannedDay } from './mlLayer.js'

let gigachatCa: Buffer | null | undefined = undefined

function loadGigachatCa(): Buffer | null {
  if (gigachatCa !== undefined) return gigachatCa
  try {
    gigachatCa = readFileSync(resolve(process.cwd(), 'server/certs/russian_trusted_root_ca.pem'))
  } catch {
    gigachatCa = null
  }
  return gigachatCa
}

async function gigachatRequest(url: string, init: { method: string; headers: Record<string, string>; body: string }): Promise<{ ok: boolean; status: number; json: () => Promise<unknown>; text: () => Promise<string> }> {
  const target = new URL(url)
  const ca = loadGigachatCa()
  return new Promise((resolvePromise, reject) => {
    const request = https.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || 443,
        path: target.pathname + target.search,
        method: init.method,
        headers: init.headers,
        family: 4,
        ...(ca ? { ca } : {}),
      },
      (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk) => chunks.push(chunk as Buffer))
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          const status = response.statusCode || 0
          resolvePromise({
            ok: status >= 200 && status < 300,
            status,
            text: async () => text,
            json: async () => JSON.parse(text) as unknown,
          })
        })
      },
    )
    request.on('error', reject)
    request.end(init.body)
  })
}

export type RiskNote = {
  level: 'info' | 'warning' | 'critical'
  title: string
  text: string
}

export type TransferInfo = {
  ticketId: string
  ticketTitle: string
  transferMinutes: number
  transferHub: string
  routeToHub: string
  whatToDo: string
  places: string
}

export type BudgetBreakdown = {
  total: number
  tickets: number | null
  stays: number | null
  attractions: number
  food: number
  note: string
}

export type GeneratedItinerary = {
  mode: 'ai' | 'demo'
  summary: string
  routeTitle: string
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
    }>
  }>
  bookings?: {
    hotel: string | null
    ticket: string | null
  }
  recommendations?: RiskNote[]
  transfers?: TransferInfo[]
  budget?: BudgetBreakdown
}

const PACE_LABEL: Record<string, string> = {
  'Не спеша': 'Спокойный темп',
  'Сбалансированно': 'Сбалансированный темп',
  'Увидеть максимум': 'Насыщенный темп',
}

function money(value: number | null): string {
  if (value === null) return 'цена не подтверждена источником'
  return `${value.toLocaleString('ru-RU')} ₽`
}

export function buildRiskNotes(context: DataContext, preferences: TripPreferencesInput): RiskNote[] {
  const notes: RiskNote[] = []
  const hasOfficialFeed = Boolean(process.env.RISK_FEED_URL)
  const city = context.city
  const rainDays = context.weather.filter((day) => day.condition === 'rain' || day.condition === 'snow')

  notes.push({
    level: 'info',
    title: 'Официальные оповещения не подключены',
    text: 'Актуальные данные о воздушных тревогах, ЧС, режиме КТО и траурных днях появятся после подключения официальных каналов. Сейчас показаны только погодные и сезонные риски из открытых данных.',
  })

  if (rainDays.length) {
    notes.push({
      level: 'warning',
      title: `Осадки в ${rainDays.length} из ${context.weather.length} дней`,
      text: `В ${city} на выбранные даты ожидаются дождь или снег. Заложите запас времени и держите в плане помещения: музеи, соборы, галереи.`,
    })
  }

  const heat = context.weather.filter((day) => day.condition === 'heat')
  if (heat.length) {
    notes.push({
      level: 'info',
      title: 'Жаркая погода',
      text: 'Планируйте длинные прогулки утром и вечером, днём оставляйте тень или помещения.',
    })
  }

  const frost = context.weather.filter((day) => day.condition === 'frost')
  if (frost.length) {
    notes.push({
      level: 'warning',
      title: 'Мороз',
      text: 'Сократите время на улице между локациями, добавьте тёплые паузы в кафе.',
    })
  }

  if (!hasOfficialFeed) {
    notes.push({
      level: 'info',
      title: 'Нет данных о лавинной и горной опасности',
      text: 'Для горных направлений проверьте предупреждения МЧС перед выездом. В маршруте такие данные не указаны, чтобы не выдавать предположения за факты.',
    })
  }

  if (String(preferences.accessibility || '') !== 'Без ограничений') {
    notes.push({
      level: 'info',
      title: 'Доступность объектов',
      text: 'В маршрут отобраны объекты с частичной или полной доступностью. Точные пандусы и лифты уточняйте на сайте объекта перед выездом.',
    })
  }

  return notes
}

export function buildTransferInfo(tickets: TransportOffer[]): TransferInfo[] {
  return tickets
    .filter((ticket) => ticket.transferMinutes !== null && ticket.transferHub)
    .map((ticket) => ({
      ticketId: ticket.id,
      ticketTitle: ticket.title,
      transferMinutes: ticket.transferMinutes as number,
      transferHub: ticket.transferHub as string,
      routeToHub: `Из зоны прилёта до выхода в город — по указателям терминала, далее к зоне пересадки. Точный путь уточните в аэропорту.`,
      whatToDo: (ticket.transferMinutes as number) >= 180
        ? 'Пересадка длинная: спланируйте выход в город или зал ожидания.'
        : 'Пересадка короткая: оставайтесь в стерильной зоне и держите запас времени.',
      places: (ticket.transferMinutes as number) >= 180
        ? 'Можно посмотреть ближайшие к хабу кафе и музейные экспозиции — список уточняется по хабу.'
        : 'Достаточно кафе и магазинов внутри терминала.',
    }))
}

export function buildBudget(
  ml: MlResult,
  context: DataContext,
  preferences: TripPreferencesInput,
  tickets: TransportOffer[],
  stays: StayOffer[],
): BudgetBreakdown {
  const dailyBudget = Number(preferences.dailyBudget || 5000)
  const total = dailyBudget * context.days
  const ticketPrice = tickets.find((ticket) => ticket.pricePerPerson !== null)?.pricePerPerson ?? null
  const stayPrice = stays.find((stay) => stay.pricePerNight !== null)?.pricePerNight ?? null
  const nights = Math.max(1, context.days - 1)

  return {
    total,
    tickets: ticketPrice !== null ? ticketPrice : null,
    stays: stayPrice !== null ? stayPrice * nights : null,
    attractions: ml.budgetPlan.attractions,
    food: ml.budgetPlan.food,
    note: ticketPrice === null || stayPrice === null
      ? 'Билеты и жильё показаны без сумм: партнёрские API не подключены. Бюджет распределён по подтверждённым данным — входным билетам и оценке питания.'
      : 'Бюджет распределён по подтверждённым партнёрским данным.',
  }
}

function composeStopTimer(index: number, durationMin: number) {
  const startMinutes = 10 * 60 + index * 150
  const endMinutes = startMinutes + durationMin
  const fmt = (value: number) => `${String(Math.floor(value / 60) % 24).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
  return `${fmt(startMinutes)}–${fmt(endMinutes)}`
}

export function composeFromMl(
  ml: MlResult,
  context: DataContext,
  preferences: TripPreferencesInput,
  selections: Record<string, unknown>,
  risks: RiskNote[],
  transfers: TransferInfo[],
  budget: BudgetBreakdown,
): GeneratedItinerary {
  const pace = String(preferences.pace || 'Сбалансированно')
  const interests = Array.isArray(preferences.interests) ? preferences.interests : []
  const groupType = String(preferences.groupType || '')

  const days = ml.days.map((day: PlannedDay) => ({
    index: day.index,
    title: day.title,
    dateLabel: day.date,
    weekdayLabel: '',
    theme: day.theme,
    paceLabel: PACE_LABEL[pace] || 'Сбалансированный темп',
    distanceLabel: `${day.distanceKm} км по маршруту`,
    transportLabel: Array.isArray(preferences.transportModes)
      ? preferences.transportModes.join(' и ')
      : 'Пешком',
    stops: day.stops.map((stop, stopIndex) => ({
      time: stop.arriveBy,
      title: `День ${day.index} · ${stop.attraction.title}`,
      duration: composeStopTimer(stopIndex, stop.durationMin),
      description: `${stop.attraction.title} — ${stop.attraction.category.toLowerCase()}. ${
        stop.ticketPrice === null
          ? 'Стоимость входа не подтверждена, уточните на месте.'
          : `Вход ${money(stop.ticketPrice)}.`
      } Часы работы: ${stop.attraction.openHours}.`,
      transfer: stop.logiсticNote,
    })),
  }))

  const first = days[0]
  const topStop = first?.stops[0]

  return {
    mode: 'demo',
    summary: `Маршрут для ${groupType || 'поездки'} на ${context.days} дн. в ${context.city}: ${
      interests.join(', ') || 'основные впечатления'
    }. Темп — ${pace.toLowerCase()}.`,
    routeTitle: `${context.city}: ${interests[0] || 'главные впечатления'}`,
    routeSubtitle: topStop ? `Начинаем с «${topStop.title.replace(/^День \d+ · /, '')}»` : 'План по дням',
    days,
    bookings: {
      hotel: typeof selections.hotel === 'string' ? selections.hotel : null,
      ticket: typeof selections.ticket === 'string' ? selections.ticket : null,
    },
    recommendations: risks,
    transfers,
    budget,
  }
}

export function buildPrompt(
  ml: MlResult,
  context: DataContext,
  preferences: TripPreferencesInput,
  selections: Record<string, unknown>,
  risks: RiskNote[],
  budget: BudgetBreakdown,
): string {
  const days = ml.days.map((day) => ({
    day: day.index,
    date: day.date,
    weather: day.weatherNote,
    distanceKm: day.distanceKm,
    stops: day.stops.map((stop) => ({
      time: stop.arriveBy,
      title: stop.attraction.title,
      category: stop.attraction.category,
      hours: stop.attraction.openHours,
      price: stop.ticketPrice,
      durationMin: stop.durationMin,
    })),
  }))

  return [
    'Ты — планировщик путешествий по России. Собери связный человеческий маршрут ТОЛЬКО из переданных ниже объектов.',
    'Не добавляй места, которых нет в списке. Не выдумывай цены, часы работы и факты.',
    'Верни только валидный JSON без markdown по схеме:',
    '{"summary": string, "routeTitle": string, "routeSubtitle": string, "days": [{"index": number, "dateLabel": string, "weekdayLabel": string, "title": string, "theme": string, "paceLabel": string, "distanceLabel": string, "transportLabel": string, "stops": [{"time": string, "title": string, "duration": string, "description": string, "transfer": string}]}]}',
    'Для каждого места: живое персонализированное описание (1–2 предложения), почему оно подходит именно этому пользователю, и практичный переезд между точками.',
    'Учитывай погоду по дням и ставь объекты в помещении в дождливые дни.',
    `Город: ${context.city}. Даты: ${context.startDate} — ${context.endDate}. Дней: ${context.days}.`,
    `Предпочтения: ${JSON.stringify(preferences)}.`,
    `Выбранные услуги: ${JSON.stringify(selections)}.`,
    `Подобранные ML-моделью дни: ${JSON.stringify(days)}.`,
    `Бюджет: ${JSON.stringify(budget)}.`,
    `Рекомендации и риски: ${JSON.stringify(risks)}.`,
    'Если цена или часы работы неизвестны — прямо напиши, что нужно уточнить, и не подставляй числа.',
  ].join('\n')
}

export function mergeItinerary(
  llm: GeneratedItinerary | null,
  ml: MlResult,
  context: DataContext,
  preferences: TripPreferencesInput,
  selections: Record<string, unknown>,
  risks: RiskNote[],
  transfers: TransferInfo[],
  budget: BudgetBreakdown,
): GeneratedItinerary {
  const base = composeFromMl(ml, context, preferences, selections, risks, transfers, budget)
  if (!llm) return base

  const llmDays = Array.isArray(llm.days) ? llm.days : []

  const days = base.days.map((fallbackDay, dayIndex) => {
    const candidate = llmDays[dayIndex]
    const mlDay = ml.days[dayIndex]
    if (!candidate || !mlDay) return fallbackDay

    const allowedTitles = mlDay.stops.map((stop) => stop.attraction.title.toLowerCase())

    const stops = fallbackDay.stops.map((fallbackStop, stopIndex) => {
      const candidateStop = Array.isArray(candidate.stops) ? candidate.stops[stopIndex] : undefined
      if (!candidateStop) return fallbackStop

      const proposedTitle = String(candidateStop.title || '')
      const grounded = allowedTitles.some((title) => proposedTitle.toLowerCase().includes(title))
      if (!grounded) return fallbackStop

      return {
        time: String(candidateStop.time || fallbackStop.time),
        title: fallbackStop.title,
        duration: String(candidateStop.duration || fallbackStop.duration),
        description: String(candidateStop.description || fallbackStop.description),
        transfer: String(candidateStop.transfer || fallbackStop.transfer),
      }
    })

    return {
      ...fallbackDay,
      title: String(candidate.title || fallbackDay.title),
      theme: String(candidate.theme || fallbackDay.theme),
      stops,
    }
  })

  return {
    ...base,
    mode: 'ai',
    summary: String(llm.summary || base.summary),
    routeTitle: String(llm.routeTitle || base.routeTitle),
    routeSubtitle: String(llm.routeSubtitle || base.routeSubtitle || ''),
    days,
  }
}

const GIGACHAT_OAUTH_URL = 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth'
const GIGACHAT_API_URL = 'https://gigachat.devices.sberbank.ru/api/v1/chat/completions'

let gigachatToken: { value: string; expiresAt: number } | null = null

async function getGigachatToken(): Promise<string | null> {
  const authKey = process.env.GIGACHAT_AUTH_KEY
  const clientId = process.env.GIGACHAT_CLIENT_ID
  const clientSecret = process.env.GIGACHAT_CLIENT_SECRET
  const credentials = authKey || (clientId && clientSecret ? Buffer.from(`${clientId}:${clientSecret}`).toString('base64') : null)
  if (!credentials) return null

  if (gigachatToken && gigachatToken.expiresAt > Date.now() + 60_000) return gigachatToken.value

  const response = await gigachatRequest(GIGACHAT_OAUTH_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      RqUID: crypto.randomUUID(),
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({ scope: process.env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS' }).toString(),
  })

  if (!response.ok) {
    console.error('GigaChat OAuth failed', response.status, await response.text())
    return null
  }

  const data = await response.json() as { access_token?: string; expires_at?: number }
  if (!data.access_token) return null
  const ttl = typeof data.expires_at === 'number' ? data.expires_at : Date.now() + 25 * 60_000
  gigachatToken = { value: data.access_token, expiresAt: ttl }
  return data.access_token
}

function extractJson(text: string): GeneratedItinerary | null {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1)) as GeneratedItinerary
    if (!parsed || !Array.isArray(parsed.days)) return null
    return { ...parsed, mode: 'ai' }
  } catch {
    return null
  }
}

export async function callGigachatLlm(prompt: string): Promise<GeneratedItinerary | null> {
  let token = await getGigachatToken()
  if (!token) return null

  for (let attempt = 1; attempt <= 2; attempt++) {
    const strict = attempt > 1
    const system = strict
      ? 'Верни ТОЛЬКО валидный JSON без пояснений и без markdown. Никакого текста до или после JSON.'
      : 'Ты создаёшь практичный маршрут по России и выводишь только JSON.'

    let response
    try {
      response = await gigachatRequest(GIGACHAT_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model: process.env.GIGACHAT_MODEL || 'GigaChat',
          temperature: strict ? 0.1 : 0.3,
          max_tokens: 4000,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
        }),
      })
    } catch (error) {
      console.error('GigaChat request error', attempt, error)
      continue
    }

    if (!response.ok) {
      const body = await response.text()
      console.error('GigaChat LLM failed', attempt, response.status, body.slice(0, 300))
      if (response.status === 401) {
        gigachatToken = null
        const fresh = await getGigachatToken()
        if (fresh) token = fresh
      }
      continue
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
    }
    const choice = data.choices?.[0]
    const text = choice?.message?.content
    if (!text) {
      console.error('GigaChat empty content', attempt, choice?.finish_reason)
      continue
    }

    const parsed = extractJson(text)
    if (parsed) return parsed

    console.error('GigaChat invalid JSON', attempt, choice?.finish_reason, text.length, JSON.stringify(text.slice(0, 200)))
  }

  return null
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1)) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

export async function callGigachatSmartSearch(
  systemPrompt: string,
  userPrompt: string,
): Promise<Record<string, unknown> | null> {
  let token = await getGigachatToken()
  if (!token) return null

  for (let attempt = 1; attempt <= 2; attempt++) {
    let response
    try {
      response = await gigachatRequest(GIGACHAT_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model: process.env.GIGACHAT_MODEL || 'GigaChat',
          temperature: 0.4,
          max_tokens: 1200,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      })
    } catch (error) {
      console.error('GigaChat smart search request error', attempt, error)
      continue
    }

    if (!response.ok) {
      const body = await response.text()
      console.error('GigaChat smart search failed', attempt, response.status, body.slice(0, 300))
      if (response.status === 401) {
        gigachatToken = null
        const fresh = await getGigachatToken()
        if (fresh) token = fresh
      }
      continue
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
    }
    const text = data.choices?.[0]?.message?.content
    if (!text) {
      console.error('GigaChat smart search empty content', attempt, data.choices?.[0]?.finish_reason)
      continue
    }

    const parsed = extractJsonObject(text)
    if (parsed) return parsed
    console.error('GigaChat smart search invalid JSON', attempt, text.slice(0, 200))
  }

  return null
}

export async function callGigachatSearchEnrichment(
  systemPrompt: string,
  userPrompt: string,
): Promise<Record<string, unknown> | null> {
  let token = await getGigachatToken()
  if (!token) return null

  for (let attempt = 1; attempt <= 2; attempt++) {
    let response
    try {
      response = await gigachatRequest(GIGACHAT_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model: process.env.GIGACHAT_MODEL || 'GigaChat',
          temperature: 0.2,
          max_tokens: 2000,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      })
    } catch (error) {
      console.error('GigaChat search enrichment request error', attempt, error)
      continue
    }

    if (!response.ok) {
      const body = await response.text()
      console.error('GigaChat search enrichment failed', attempt, response.status, body.slice(0, 300))
      if (response.status === 401) {
        gigachatToken = null
        const fresh = await getGigachatToken()
        if (fresh) token = fresh
      }
      continue
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
    }
    const text = data.choices?.[0]?.message?.content
    if (!text) {
      console.error('GigaChat search enrichment empty content', attempt, data.choices?.[0]?.finish_reason)
      continue
    }

    const parsed = extractJsonObject(text)
    if (parsed) return parsed
    console.error('GigaChat search enrichment invalid JSON', attempt, text.slice(0, 200))
  }

  return null
}
