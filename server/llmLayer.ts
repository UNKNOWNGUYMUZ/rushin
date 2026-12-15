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
  currency: 'RUB'
  tickets: number | null
  stays: number | null
  attractions: number
  food: number
  foodIsEstimate: boolean
  transport: number | null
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
      id?: string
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
    excursion: string | null
  }
  recommendations?: RiskNote[]
  transfers?: TransferInfo[]
  budget?: BudgetBreakdown
}

const PACE_LABEL: Record<string, string> = {
  'РќРµ СЃРїРµС€Р°': 'РЎРїРѕРєРѕР№РЅС‹Р№ С‚РµРјРї',
  'РЎР±Р°Р»Р°РЅСЃРёСЂРѕРІР°РЅРЅРѕ': 'РЎР±Р°Р»Р°РЅСЃРёСЂРѕРІР°РЅРЅС‹Р№ С‚РµРјРї',
  'РЈРІРёРґРµС‚СЊ РјР°РєСЃРёРјСѓРј': 'РќР°СЃС‹С‰РµРЅРЅС‹Р№ С‚РµРјРї',
}

function money(value: number | null): string {
  if (value === null) return 'С†РµРЅР° РЅРµ РїРѕРґС‚РІРµСЂР¶РґРµРЅР° РёСЃС‚РѕС‡РЅРёРєРѕРј'
  return `${value.toLocaleString('ru-RU')} в‚Ѕ`
}

export function buildRiskNotes(context: DataContext, preferences: TripPreferencesInput): RiskNote[] {
  const notes: RiskNote[] = []
  const hasOfficialFeed = Boolean(process.env.RISK_FEED_URL)
  const city = context.city
  const rainDays = context.weather.filter((day) => day.condition === 'rain' || day.condition === 'snow')
  const isClimate = context.weather.length > 0 && context.weather.every((day) => day.kind === 'climate')
  if (isClimate) {
    notes.push({
      level: 'info',
      title: 'Погода указана как климатическая оценка',
      text: 'До даты поездки больше 15 дней, точный прогноз пока недоступен. Показана оценка по сезону, а не прогноз.',
    })
  }

  notes.push({
    level: 'info',
    title: 'РћС„РёС†РёР°Р»СЊРЅС‹Рµ РѕРїРѕРІРµС‰РµРЅРёСЏ РЅРµ РїРѕРґРєР»СЋС‡РµРЅС‹',
    text: 'РђРєС‚СѓР°Р»СЊРЅС‹Рµ РґР°РЅРЅС‹Рµ Рѕ РІРѕР·РґСѓС€РЅС‹С… С‚СЂРµРІРѕРіР°С…, Р§РЎ, СЂРµР¶РёРјРµ РљРўРћ Рё С‚СЂР°СѓСЂРЅС‹С… РґРЅСЏС… РїРѕСЏРІСЏС‚СЃСЏ РїРѕСЃР»Рµ РїРѕРґРєР»СЋС‡РµРЅРёСЏ РѕС„РёС†РёР°Р»СЊРЅС‹С… РєР°РЅР°Р»РѕРІ. РЎРµР№С‡Р°СЃ РїРѕРєР°Р·Р°РЅС‹ С‚РѕР»СЊРєРѕ РїРѕРіРѕРґРЅС‹Рµ Рё СЃРµР·РѕРЅРЅС‹Рµ СЂРёСЃРєРё РёР· РѕС‚РєСЂС‹С‚С‹С… РґР°РЅРЅС‹С….',
  })

  if (rainDays.length) {
    notes.push({
      level: 'warning',
      title: isClimate
        ? `Климатически возможны осадки в ${rainDays.length} из ${context.weather.length} дней (оценка)`
        : `Осадки в ${rainDays.length} из ${context.weather.length} дней`,
      text: isClimate
        ? `В ${city} на выбранные даты по климатическим данным возможны дождь или снег. Это оценка, а не прогноз: заложите запас времени и держите в плане помещения.`
        : `В ${city} на выбранные даты прогнозируются дождь или снег. Заложите запас времени и держите в плане помещения.`,
    })
  }

  const heat = context.weather.filter((day) => day.condition === 'heat')
  if (heat.length) {
    notes.push({
      level: 'info',
      title: 'Р–Р°СЂРєР°СЏ РїРѕРіРѕРґР°',
      text: 'РџР»Р°РЅРёСЂСѓР№С‚Рµ РґР»РёРЅРЅС‹Рµ РїСЂРѕРіСѓР»РєРё СѓС‚СЂРѕРј Рё РІРµС‡РµСЂРѕРј, РґРЅС‘Рј РѕСЃС‚Р°РІР»СЏР№С‚Рµ С‚РµРЅСЊ РёР»Рё РїРѕРјРµС‰РµРЅРёСЏ.',
    })
  }

  const frost = context.weather.filter((day) => day.condition === 'frost')
  if (frost.length) {
    notes.push({
      level: 'warning',
      title: 'РњРѕСЂРѕР·',
      text: 'РЎРѕРєСЂР°С‚РёС‚Рµ РІСЂРµРјСЏ РЅР° СѓР»РёС†Рµ РјРµР¶РґСѓ Р»РѕРєР°С†РёСЏРјРё, РґРѕР±Р°РІСЊС‚Рµ С‚С‘РїР»С‹Рµ РїР°СѓР·С‹ РІ РєР°С„Рµ.',
    })
  }

  if (!hasOfficialFeed) {
    notes.push({
      level: 'info',
      title: 'РќРµС‚ РґР°РЅРЅС‹С… Рѕ Р»Р°РІРёРЅРЅРѕР№ Рё РіРѕСЂРЅРѕР№ РѕРїР°СЃРЅРѕСЃС‚Рё',
      text: 'Р”Р»СЏ РіРѕСЂРЅС‹С… РЅР°РїСЂР°РІР»РµРЅРёР№ РїСЂРѕРІРµСЂСЊС‚Рµ РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёСЏ РњР§РЎ РїРµСЂРµРґ РІС‹РµР·РґРѕРј. Р’ РјР°СЂС€СЂСѓС‚Рµ С‚Р°РєРёРµ РґР°РЅРЅС‹Рµ РЅРµ СѓРєР°Р·Р°РЅС‹, С‡С‚РѕР±С‹ РЅРµ РІС‹РґР°РІР°С‚СЊ РїСЂРµРґРїРѕР»РѕР¶РµРЅРёСЏ Р·Р° С„Р°РєС‚С‹.',
    })
  }

  if (String(preferences.accessibility || '') !== 'Р‘РµР· РѕРіСЂР°РЅРёС‡РµРЅРёР№') {
    notes.push({
      level: 'info',
      title: 'Р”РѕСЃС‚СѓРїРЅРѕСЃС‚СЊ РѕР±СЉРµРєС‚РѕРІ',
      text: 'Р’ РјР°СЂС€СЂСѓС‚ РѕС‚РѕР±СЂР°РЅС‹ РѕР±СЉРµРєС‚С‹ СЃ С‡Р°СЃС‚РёС‡РЅРѕР№ РёР»Рё РїРѕР»РЅРѕР№ РґРѕСЃС‚СѓРїРЅРѕСЃС‚СЊСЋ. РўРѕС‡РЅС‹Рµ РїР°РЅРґСѓСЃС‹ Рё Р»РёС„С‚С‹ СѓС‚РѕС‡РЅСЏР№С‚Рµ РЅР° СЃР°Р№С‚Рµ РѕР±СЉРµРєС‚Р° РїРµСЂРµРґ РІС‹РµР·РґРѕРј.',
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
      routeToHub: `РР· Р·РѕРЅС‹ РїСЂРёР»С‘С‚Р° РґРѕ РІС‹С…РѕРґР° РІ РіРѕСЂРѕРґ вЂ” РїРѕ СѓРєР°Р·Р°С‚РµР»СЏРј С‚РµСЂРјРёРЅР°Р»Р°, РґР°Р»РµРµ Рє Р·РѕРЅРµ РїРµСЂРµСЃР°РґРєРё. РўРѕС‡РЅС‹Р№ РїСѓС‚СЊ СѓС‚РѕС‡РЅРёС‚Рµ РІ Р°СЌСЂРѕРїРѕСЂС‚Сѓ.`,
      whatToDo: (ticket.transferMinutes as number) >= 180
        ? 'РџРµСЂРµСЃР°РґРєР° РґР»РёРЅРЅР°СЏ: СЃРїР»Р°РЅРёСЂСѓР№С‚Рµ РІС‹С…РѕРґ РІ РіРѕСЂРѕРґ РёР»Рё Р·Р°Р» РѕР¶РёРґР°РЅРёСЏ.'
        : 'РџРµСЂРµСЃР°РґРєР° РєРѕСЂРѕС‚РєР°СЏ: РѕСЃС‚Р°РІР°Р№С‚РµСЃСЊ РІ СЃС‚РµСЂРёР»СЊРЅРѕР№ Р·РѕРЅРµ Рё РґРµСЂР¶РёС‚Рµ Р·Р°РїР°СЃ РІСЂРµРјРµРЅРё.',
      places: (ticket.transferMinutes as number) >= 180
        ? 'РњРѕР¶РЅРѕ РїРѕСЃРјРѕС‚СЂРµС‚СЊ Р±Р»РёР¶Р°Р№С€РёРµ Рє С…Р°Р±Сѓ РєР°С„Рµ Рё РјСѓР·РµР№РЅС‹Рµ СЌРєСЃРїРѕР·РёС†РёРё вЂ” СЃРїРёСЃРѕРє СѓС‚РѕС‡РЅСЏРµС‚СЃСЏ РїРѕ С…Р°Р±Сѓ.'
        : 'Р”РѕСЃС‚Р°С‚РѕС‡РЅРѕ РєР°С„Рµ Рё РјР°РіР°Р·РёРЅРѕРІ РІРЅСѓС‚СЂРё С‚РµСЂРјРёРЅР°Р»Р°.',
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
    currency: 'RUB',
    tickets: ticketPrice !== null ? ticketPrice : null,
    stays: stayPrice !== null ? stayPrice * nights : null,
    attractions: ml.budgetPlan.attractions,
    food: ml.budgetPlan.food,
    foodIsEstimate: true,
    transport: null,
    note: ticketPrice === null || stayPrice === null
      ? 'Часть статей не включена в расчёт: нет подтверждённых цен. Питание — оценка.'
      : 'Бюджет рассчитан по подтверждённым данным и оценке питания.',
  }
}

function composeStopTimer(index: number, durationMin: number) {
  const startMinutes = 10 * 60 + index * 150
  const endMinutes = startMinutes + durationMin
  const fmt = (value: number) => `${String(Math.floor(value / 60) % 24).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
  return `${fmt(startMinutes)}вЂ“${fmt(endMinutes)}`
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
  const pace = String(preferences.pace || 'РЎР±Р°Р»Р°РЅСЃРёСЂРѕРІР°РЅРЅРѕ')
  const interests = Array.isArray(preferences.interests) ? preferences.interests : []
  const groupType = String(preferences.groupType || '')

  const days = ml.days.map((day: PlannedDay) => ({
    index: day.index,
    title: day.title,
    dateLabel: day.date,
    weekdayLabel: '',
    theme: day.theme,
    paceLabel: PACE_LABEL[pace] || 'РЎР±Р°Р»Р°РЅСЃРёСЂРѕРІР°РЅРЅС‹Р№ С‚РµРјРї',
    distanceLabel: `${day.distanceKm} РєРј РїРѕ РјР°СЂС€СЂСѓС‚Сѓ`,
    transportLabel: Array.isArray(preferences.transportModes)
      ? preferences.transportModes.join(' Рё ')
      : 'РџРµС€РєРѕРј',
    stops: day.stops.map((stop, stopIndex) => ({
      time: stop.arriveBy,
      title: `Р”РµРЅСЊ ${day.index} В· ${stop.attraction.title}`,
      duration: composeStopTimer(stopIndex, stop.durationMin),
      description: `${stop.attraction.title} вЂ” ${stop.attraction.category.toLowerCase()}. ${
        stop.ticketPrice === null
          ? 'РЎС‚РѕРёРјРѕСЃС‚СЊ РІС…РѕРґР° РЅРµ РїРѕРґС‚РІРµСЂР¶РґРµРЅР°, СѓС‚РѕС‡РЅРёС‚Рµ РЅР° РјРµСЃС‚Рµ.'
          : `Р’С…РѕРґ ${money(stop.ticketPrice)}.`
      } Р§Р°СЃС‹ СЂР°Р±РѕС‚С‹: ${stop.attraction.openHours}.`,
      transfer: stop.logiСЃticNote,
    })),
  }))

  const first = days[0]
  const topStop = first?.stops[0]

  return {
    mode: 'demo',
    summary: `РњР°СЂС€СЂСѓС‚ РґР»СЏ ${groupType || 'РїРѕРµР·РґРєРё'} РЅР° ${context.days} РґРЅ. РІ ${context.city}: ${
      interests.join(', ') || 'РѕСЃРЅРѕРІРЅС‹Рµ РІРїРµС‡Р°С‚Р»РµРЅРёСЏ'
    }. РўРµРјРї вЂ” ${pace.toLowerCase()}.`,
    routeTitle: `${context.city}: ${interests[0] || 'РіР»Р°РІРЅС‹Рµ РІРїРµС‡Р°С‚Р»РµРЅРёСЏ'}`,
    routeSubtitle: topStop ? `РќР°С‡РёРЅР°РµРј СЃ В«${topStop.title.replace(/^Р”РµРЅСЊ \d+ В· /, '')}В»` : 'РџР»Р°РЅ РїРѕ РґРЅСЏРј',
    days,
    bookings: {
      hotel: typeof selections.hotel === 'string' ? selections.hotel : null,
      ticket: typeof selections.ticket === 'string' ? selections.ticket : null,
      excursion: typeof selections.excursion === 'string' ? selections.excursion : null,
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
      id: stop.attraction.id,
      time: stop.arriveBy,
      title: stop.attraction.title,
      category: stop.attraction.category,
      hours: stop.attraction.openHours,
      price: stop.ticketPrice,
      durationMin: stop.durationMin,
    })),
  }))

  return [
    'РўС‹ вЂ” РїР»Р°РЅРёСЂРѕРІС‰РёРє РїСѓС‚РµС€РµСЃС‚РІРёР№ РїРѕ Р РѕСЃСЃРёРё. РЎРѕР±РµСЂРё СЃРІСЏР·РЅС‹Р№ С‡РµР»РѕРІРµС‡РµСЃРєРёР№ РјР°СЂС€СЂСѓС‚ РўРћР›Р¬РљРћ РёР· РїРµСЂРµРґР°РЅРЅС‹С… РЅРёР¶Рµ РѕР±СЉРµРєС‚РѕРІ.',
    'РќРµ РґРѕР±Р°РІР»СЏР№ РјРµСЃС‚Р°, РєРѕС‚РѕСЂС‹С… РЅРµС‚ РІ СЃРїРёСЃРєРµ. РќРµ РІС‹РґСѓРјС‹РІР°Р№ С†РµРЅС‹, С‡Р°СЃС‹ СЂР°Р±РѕС‚С‹ Рё С„Р°РєС‚С‹.',
    'Р’РµСЂРЅРё С‚РѕР»СЊРєРѕ РІР°Р»РёРґРЅС‹Р№ JSON Р±РµР· markdown РїРѕ СЃС…РµРјРµ:',
    '{"summary": string, "routeTitle": string, "routeSubtitle": string, "days": [{"index": number, "dateLabel": string, "weekdayLabel": string, "title": string, "theme": string, "paceLabel": string, "distanceLabel": string, "transportLabel": string, "stops": [{"id": string, "time": string, "title": string, "duration": string, "description": string, "transfer": string}]}]}',
    'Р”Р»СЏ РєР°Р¶РґРѕРіРѕ РјРµСЃС‚Р°: Р¶РёРІРѕРµ РїРµСЂСЃРѕРЅР°Р»РёР·РёСЂРѕРІР°РЅРЅРѕРµ РѕРїРёСЃР°РЅРёРµ (1вЂ“2 РїСЂРµРґР»РѕР¶РµРЅРёСЏ), РїРѕС‡РµРјСѓ РѕРЅРѕ РїРѕРґС…РѕРґРёС‚ РёРјРµРЅРЅРѕ СЌС‚РѕРјСѓ РїРѕР»СЊР·РѕРІР°С‚РµР»СЋ, Рё РїСЂР°РєС‚РёС‡РЅС‹Р№ РїРµСЂРµРµР·Рґ РјРµР¶РґСѓ С‚РѕС‡РєР°РјРё.',
    'РЈС‡РёС‚С‹РІР°Р№ РїРѕРіРѕРґСѓ РїРѕ РґРЅСЏРј Рё СЃС‚Р°РІСЊ РѕР±СЉРµРєС‚С‹ РІ РїРѕРјРµС‰РµРЅРёРё РІ РґРѕР¶РґР»РёРІС‹Рµ РґРЅРё.',
    `Р“РѕСЂРѕРґ: ${context.city}. Р”Р°С‚С‹: ${context.startDate} вЂ” ${context.endDate}. Р”РЅРµР№: ${context.days}.`,
    `РџСЂРµРґРїРѕС‡С‚РµРЅРёСЏ: ${JSON.stringify(preferences)}.`,
    `Р’С‹Р±СЂР°РЅРЅС‹Рµ СѓСЃР»СѓРіРё: ${JSON.stringify(selections)}.`,
    `РџРѕРґРѕР±СЂР°РЅРЅС‹Рµ ML-РјРѕРґРµР»СЊСЋ РґРЅРё: ${JSON.stringify(days)}.`,
    `Р‘СЋРґР¶РµС‚: ${JSON.stringify(budget)}.`,
    `Р РµРєРѕРјРµРЅРґР°С†РёРё Рё СЂРёСЃРєРё: ${JSON.stringify(risks)}.`,
    'Р•СЃР»Рё С†РµРЅР° РёР»Рё С‡Р°СЃС‹ СЂР°Р±РѕС‚С‹ РЅРµРёР·РІРµСЃС‚РЅС‹ вЂ” РїСЂСЏРјРѕ РЅР°РїРёС€Рё, С‡С‚Рѕ РЅСѓР¶РЅРѕ СѓС‚РѕС‡РЅРёС‚СЊ, Рё РЅРµ РїРѕРґСЃС‚Р°РІР»СЏР№ С‡РёСЃР»Р°.',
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

    const stops = fallbackDay.stops.map((fallbackStop, stopIndex) => {
      const candidateStop = Array.isArray(candidate.stops) ? candidate.stops[stopIndex] : undefined
      if (!candidateStop) return fallbackStop

      const expectedId = mlDay.stops[stopIndex]?.attraction.id
      const proposedId = String(candidateStop.id || '')
      if (!expectedId || proposedId !== expectedId) return fallbackStop

      return {
        id: expectedId,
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
