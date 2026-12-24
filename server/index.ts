import 'dotenv/config'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import crypto from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import express, { type NextFunction, type Request, type Response } from 'express'
import { existsSync } from 'node:fs'
import { collectCityPlaces, collectContext, getCityEvents, type TripPreferencesInput } from './dataLayer.js'
import { runMl, type HistoryTrip } from './mlLayer.js'
import {
  buildBudget,
  buildPrompt,
  buildRiskNotes,
  buildTransferInfo,
  callGigachatLlm,
  callGigachatSmartSearch,
  callGigachatSearchEnrichment,
  mergeItinerary,
} from './llmLayer.js'

const dataDirectory = resolve(process.cwd(), 'data')
mkdirSync(dataDirectory, { recursive: true })
const databasePath = resolve(dataDirectory, 'rusin.sqlite')
const db = new DatabaseSync(databasePath)

db.exec(`
  pragma foreign_keys = on;
  pragma journal_mode = wal;

  create table if not exists users (
    id text primary key,
    email text not null unique,
    password_hash text not null,
    created_at text not null
  );

  create table if not exists sessions (
    id text primary key,
    user_id text not null references users(id) on delete cascade,
    expires_at text not null,
    created_at text not null
  );

  create table if not exists trip_preferences (
    user_id text primary key references users(id) on delete cascade,
    city text not null,
    origin text not null default 'Москва',
    start_date text not null,
    end_date text not null,
    adults integer not null,
    children integer not null,
    group_type text not null,
    interests text not null,
    pace text not null,
    transport_modes text not null,
    walking_distance text not null,
    daily_budget integer not null,
    wishes text not null,
    accessibility text not null,
    updated_at text not null
  );

  create table if not exists favorites (
    id text primary key,
    user_id text not null references users(id) on delete cascade,
    category text not null,
    title text not null,
    created_at text not null,
    unique(user_id, category, title)
  );

  create table if not exists trips (
    id text primary key,
    user_id text not null references users(id) on delete cascade,
    preferences text not null,
    selections text not null,
    created_at text not null
  );

  create table if not exists partner_clicks (
    id text primary key,
    user_id text references users(id) on delete set null,
    category text not null,
    partner_name text not null,
    offer_title text not null,
    created_at text not null
  );
`)
const tripColumns = db.prepare('pragma table_info(trips)').all() as Array<{ name: string }>
if (!tripColumns.some((column) => column.name === 'generated_route')) {
  db.exec('alter table trips add column generated_route text')
}
const preferenceColumns = db.prepare('pragma table_info(trip_preferences)').all() as Array<{ name: string }>
if (!preferenceColumns.some((column) => column.name === 'origin')) {
  db.exec("alter table trip_preferences add column origin text not null default 'Москва'")
}

const app = express()
const port = Number(process.env.PORT || 3001)
const cookieName = 'rusin_session'

app.use(cors({
  origin: [
    process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173',
    'https://ruseen.ru',
  ],
  credentials: true,
}))
app.use(express.json({ limit: '1mb' }))

type AuthRequest = Request & { userId?: string }

function badRequest(res: Response, message: string) {
  res.status(400).json({ error: message })
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function parseCookies(header: string | undefined) {
  const cookies: Record<string, string> = {}
  for (const item of (header || '').split(';')) {
    const separator = item.indexOf('=')
    if (separator < 0) continue
    cookies[item.slice(0, separator).trim()] =
      decodeURIComponent(item.slice(separator + 1).trim())
  }
  return cookies
}

function nowIso() {
  return new Date().toISOString()
}

function parseGeneratedJson(text: string): Record<string, unknown> {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
  return JSON.parse(cleaned) as Record<string, unknown>
}

function normalizeGeneratedRoute(value: Record<string, unknown>) {
  const rawDays = Array.isArray(value.days) ? value.days : []
  const normalizedDays = rawDays.map((rawDay, dayIndex) => {
    const day = rawDay && typeof rawDay === 'object'
      ? rawDay as Record<string, unknown>
      : {}
    const rawStops = Array.isArray(day.stops) ? day.stops : []
    const stops = rawStops.map((rawStop, stopIndex) => {
      if (typeof rawStop === 'string') {
        return {
          time: stopIndex === 0 ? '10:00' : `${10 + stopIndex * 2}:00`,
          title: rawStop,
          duration: 'Уточнить длительность',
          description: rawStop,
          transfer: 'Переезд уточнить по навигатору',
        }
      }
      const stop = rawStop && typeof rawStop === 'object'
        ? rawStop as Record<string, unknown>
        : {}
      return {
        time: String(stop.time || `${10 + stopIndex * 2}:00`),
        title: String(stop.title || `Точка ${stopIndex + 1}`),
        duration: String(stop.duration || 'Уточнить длительность'),
        description: String(stop.description || stop.note || 'Практичная остановка маршрута'),
        transfer: String(stop.transfer || stop.route || 'Переезд уточнить по навигатору'),
      }
    })
    return {
      index: Number(day.index || dayIndex + 1),
      dateLabel: String(day.dateLabel || ''),
      weekdayLabel: String(day.weekdayLabel || ''),
      title: String(day.title || `День ${dayIndex + 1}`),
      theme: String(day.theme || ''),
      paceLabel: String(day.paceLabel || 'Сбалансированный темп'),
      distanceLabel: String(day.distanceLabel || ''),
      transportLabel: String(day.transportLabel || ''),
      stops,
    }
  })
  return {
    mode: 'ai',
    summary: String(value.summary || 'Маршрут по вашим предпочтениям'),
    routeTitle: String(value.routeTitle || value.summary || 'Ваш маршрут'),
    routeSubtitle: String(value.routeSubtitle || ''),
    days: normalizedDays,
  }
}

function buildDemoItinerary(preferences: Record<string, unknown>, selections: Record<string, unknown>) {
  const startDate = String(preferences.startDate || '')
  const endDate = String(preferences.endDate || '')
  const interests = Array.isArray(preferences.interests) ? preferences.interests : []
  const days = Math.max(
    1,
    Math.round(
      (new Date(`${endDate}T00:00:00`).getTime() - new Date(`${startDate}T00:00:00`).getTime())
        / 86400000,
    ) + 1,
  )

  const city = String(preferences.city || 'города')
  return {
    mode: 'demo',
    summary: `Маршрут для ${preferences.city || 'города'} на ${days} дней, учитывающий темп «${preferences.pace || 'Сбалансированно'}» и интересы: ${interests.join(', ') || 'поездка'}.`,
    routeTitle: `Открытия и паузы в ${city}`,
    routeSubtitle: `${days} дней · адаптированный темп`,
    days: Array.from({ length: days }, (_, index) => ({
      index: index + 1,
      dateLabel: '',
      weekdayLabel: '',
      title: index === 0 ? 'Приезд и знакомство' : index === days - 1 ? 'Свободное утро и отъезд' : 'Искусство и открытия',
      theme: index === 0 ? 'Приезд' : index === days - 1 ? 'Отъезд' : 'Главные места',
      paceLabel: 'Сбалансированный темп',
      distanceLabel: '≈ 5–7 км',
      transportLabel: 'Пешком и общественный транспорт',
      stops: index === 0
        ? [
          { time: '12:00', title: 'Заезд и отдых', duration: '12:00–13:00 · 1 час', description: 'Разместиться и оставить вещи.', transfer: 'До отеля — по карте и на общественном транспорте.' },
          { time: '14:00', title: 'Обзорная прогулка', duration: '14:00–16:00 · 2 часа', description: 'Познакомиться с центром города и найти удобные точки для следующих дней.', transfer: 'Двигайтесь по заранее сохранённому маршруту.' },
          { time: '18:00', title: 'Ужин рядом с отелем', duration: '18:00–19:30 · 1 ч 30 мин', description: 'Лёгкий ужин без дальних переездов.', transfer: '5–15 мин пешком от отеля.' },
        ]
        : index === days - 1
          ? [
            { time: '09:00', title: 'Завтрак', duration: '09:00–10:00 · 1 час', description: 'Спокойный завтрак и сбор вещей.', transfer: 'Без длительных переездов.' },
            { time: '11:00', title: 'Последняя прогулка', duration: '11:00–12:30 · 1 ч 30 мин', description: 'Короткая прогулка по ближайшему району.', transfer: 'Вернуться к отелю за вещами.' },
            { time: '15:00', title: 'Отъезд', duration: 'Поезда и билеты на заранее выбранное время', description: 'Заложить запас на дорогу до вокзала или аэропорта.', transfer: 'Уточнить время в навигаторе перед выездом.' },
          ]
          : [
            { time: '10:00', title: 'Главная достопримечательность', duration: '10:00–12:30 · 2 ч 30 мин', description: 'Посетить ключевую точку по интересам и взять запас на очередь.', transfer: 'Доехать на общественном транспорте или на такси.' },
            { time: '13:00', title: 'Обед', duration: '13:00–14:00 · 1 час', description: 'Кафе рядом с центральной локацией.', transfer: 'До кафе — 5–15 мин пешком.' },
            { time: '15:00', title: 'Музей', duration: '15:00–17:30 · 2 ч 30 мин', description: 'Основная культурная точка дня по выбранным интересам.', transfer: 'Уточнить вход и способ доступа заранее.' },
            { time: '18:30', title: 'Свободный вечер', duration: '18:30–20:00 · 1 ч 30 мин', description: 'Спокойный ужин или прогулка без обязательных задач.', transfer: 'Без обязательных переездов.' },
          ],
    })),
    bookings: {
      hotel: selections.hotel,
      ticket: selections.ticket,
    },
  }
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const sessionId = parseCookies(req.headers.cookie)[cookieName]
  if (!sessionId) {
    res.status(401).json({ error: 'Требуется авторизация' })
    return
  }

  const session = db.prepare(`
    select user_id
    from sessions
    where id = ? and expires_at > ?
  `).get(sessionId, nowIso()) as { user_id: string } | undefined

  if (!session) {
    res.status(401).json({ error: 'Сессия недействительна' })
    return
  }
  req.userId = session.user_id
  next()
}

function setSessionCookie(res: Response, sessionId: string) {
  const secure = process.env.NODE_ENV === 'production'
  const sameSite = process.env.COOKIE_SAME_SITE || (secure ? 'None' : 'Lax')
  res.setHeader(
    'Set-Cookie',
    `${cookieName}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${60 * 60 * 24 * 30}${secure ? '; Secure' : ''}`,
  )
}

app.get('/api/health', (_req, res) => {
  db.prepare('select 1').get()
  res.json({ ok: true, database: 'sqlite' })
})

const HOTEL_PARTNER_URL = process.env.HOTEL_PARTNER_URL?.trim()
  || 'https://tutu.tpx.lu/nBddwg2B?erid=2Vtzquk5tue'

const partnerCatalog = [
  {
    category: 'hotel',
    name: 'Туту',
    url: HOTEL_PARTNER_URL,
  },
  {
    category: 'ticket',
    name: 'Туту',
    url: process.env.PARTNER_TICKETS_URL || 'https://www.tutu.ru/',
  },
] as const

function isSafePartnerUrl(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

app.get('/api/partners', (_req, res) => {
  res.json({
    partners: partnerCatalog.filter((partner) => isSafePartnerUrl(partner.url)),
  })
})

app.post('/api/partners/click', (req: AuthRequest, res) => {
  const { category, offerTitle, partnerName } = req.body
  const partner = partnerCatalog.find((item) =>
    item.category === category && item.name === partnerName,
  )
  if (!partner || !isSafePartnerUrl(partner.url) || !isNonEmptyString(offerTitle)) {
    return badRequest(res, 'Некорректный партнёрский переход')
  }

  db.prepare(`
    insert into partner_clicks (id, user_id, category, partner_name, offer_title, created_at)
    values (?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    req.userId || null,
    category,
    partner.name,
    offerTitle,
    nowIso(),
  )

  res.json({ url: partner.url })
})

type PartnerSearchPayload = {
  category: 'hotel' | 'ticket'
  city?: string
  startDate?: string
  endDate?: string
  offerTitle?: string
  origin?: string
}

function appendSearchParam(url: URL, key: string, value: string | undefined) {
  if (value) url.searchParams.set(key, value)
}

function buildPartnerSearchUrl(payload: PartnerSearchPayload): string | null {
  const category = payload.category

  if (category === 'hotel') {
    return HOTEL_PARTNER_URL
  }

  if (category === 'ticket') {
    const base = process.env.TUTU_AFFILIATE_URL || 'https://www.tutu.ru/'
    const url = new URL(base)
    appendSearchParam(url, 'from', payload.origin)
    appendSearchParam(url, 'to', payload.city)
    appendSearchParam(url, 'date', payload.startDate)
    const marker = process.env.TRAVELPAYOUTS_MARKER
    if (marker) appendSearchParam(url, 'marker', marker)
    return url.toString()
  }

  return null
}

app.post('/api/partners/search', (req, res) => {
  const payload = req.body as PartnerSearchPayload
  if (!['hotel', 'ticket'].includes(payload.category)) {
    return badRequest(res, 'Некорректная категория партнёра')
  }
  const url = buildPartnerSearchUrl(payload)
  if (!url) return badRequest(res, 'Не удалось сформировать партнёрскую ссылку')
  res.json({ url })
})

app.post('/api/auth/register', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!email || !email.includes('@')) return badRequest(res, 'Укажите корректный email')
  if (password.length < 8) return badRequest(res, 'Пароль должен содержать минимум 8 символов')
  if (db.prepare('select id from users where email = ?').get(email)) {
    res.status(409).json({ error: 'Пользователь с таким email уже существует' })
    return
  }

  const id = crypto.randomUUID()
  const passwordHash = await bcrypt.hash(password, 12)
  db.prepare(
    'insert into users (id, email, password_hash, created_at) values (?, ?, ?, ?)',
  ).run(id, email, passwordHash, nowIso())

  const sessionId = crypto.randomBytes(32).toString('hex')
  db.prepare(
    'insert into sessions (id, user_id, expires_at, created_at) values (?, ?, ?, ?)',
  ).run(sessionId, id, new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), nowIso())
  setSessionCookie(res, sessionId)
  res.status(201).json({ user: { id, email } })
})

app.post('/api/auth/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!email || !password) return badRequest(res, 'Укажите email и пароль')

  const user = db.prepare(
    'select id, email, password_hash from users where email = ?',
  ).get(email) as { id: string; email: string; password_hash: string } | undefined

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    res.status(401).json({ error: 'Неверный email или пароль' })
    return
  }

  const sessionId = crypto.randomBytes(32).toString('hex')
  db.prepare(
    'insert into sessions (id, user_id, expires_at, created_at) values (?, ?, ?, ?)',
  ).run(sessionId, user.id, new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), nowIso())
  setSessionCookie(res, sessionId)
  res.json({ user: { id: user.id, email: user.email } })
})

app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res) => {
  const sessionId = parseCookies(req.headers.cookie)[cookieName]
  db.prepare('delete from sessions where id = ?').run(sessionId)
  res.setHeader('Set-Cookie', `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`)
  res.status(204).send()
})

app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
  const user = db.prepare(
    'select id, email, created_at from users where id = ?',
  ).get(req.userId) as { id: string; email: string; created_at: string } | undefined
  if (!user) {
    res.status(404).json({ error: 'Пользователь не найден' })
    return
  }
  res.json({ user })
})

app.put('/api/preferences', requireAuth, (req: AuthRequest, res) => {
  const value = req.body
  const requiredStrings = ['city', 'startDate', 'endDate', 'groupType', 'pace', 'walkingDistance', 'wishes', 'accessibility']
  if (!requiredStrings.every((key) => isNonEmptyString(value?.[key]))) {
    return badRequest(res, 'Проверьте обязательные поля анкеты')
  }
  if (!Array.isArray(value.interests) || !Array.isArray(value.transportModes)) {
    return badRequest(res, 'Интересы и способы передвижения должны быть списками')
  }
  if (!Number.isInteger(value.adults) || value.adults < 1 || !Number.isInteger(value.children) || value.children < 0) {
    return badRequest(res, 'Некорректные данные о составе путешествия')
  }
  if (!Number.isInteger(value.dailyBudget) || value.dailyBudget < 1000) {
    return badRequest(res, 'Некорректный дневной бюджет')
  }
  const origin = typeof value.origin === 'string' && value.origin.trim() ? value.origin.trim() : 'Москва'

  db.prepare(`
    insert into trip_preferences (
      user_id, city, origin, start_date, end_date, adults, children, group_type, interests,
      pace, transport_modes, walking_distance, daily_budget, wishes, accessibility, updated_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(user_id) do update set
      city=excluded.city, origin=excluded.origin, start_date=excluded.start_date, end_date=excluded.end_date,
      adults=excluded.adults, children=excluded.children, group_type=excluded.group_type,
      interests=excluded.interests, pace=excluded.pace, transport_modes=excluded.transport_modes,
      walking_distance=excluded.walking_distance, daily_budget=excluded.daily_budget,
      wishes=excluded.wishes, accessibility=excluded.accessibility, updated_at=excluded.updated_at
  `).run(
    req.userId, value.city, origin, value.startDate, value.endDate, value.adults, value.children,
    value.groupType, JSON.stringify(value.interests), value.pace,
    JSON.stringify(value.transportModes), value.walkingDistance, value.dailyBudget,
    value.wishes, value.accessibility, nowIso(),
  )
  res.status(204).send()
})

app.get('/api/preferences', requireAuth, (req: AuthRequest, res) => {
  const row = db.prepare(`
    select city, origin, start_date, end_date, adults, children, group_type, interests, pace,
           transport_modes, walking_distance, daily_budget, wishes, accessibility
    from trip_preferences where user_id = ?
  `).get(req.userId) as Record<string, unknown> | undefined

  if (!row) {
    res.status(404).json({ error: 'Анкета ещё не сохранена' })
    return
  }
  res.json({
    preferences: {
      city: row.city,
      origin: row.origin || 'Москва',
      startDate: row.start_date,
      endDate: row.end_date,
      adults: row.adults,
      children: row.children,
      groupType: row.group_type,
      interests: JSON.parse(String(row.interests)),
      pace: row.pace,
      transportModes: JSON.parse(String(row.transport_modes)),
      walkingDistance: row.walking_distance,
      dailyBudget: row.daily_budget,
      wishes: row.wishes,
      accessibility: row.accessibility,
    },
  })
})

app.get('/api/favorites', requireAuth, (req: AuthRequest, res) => {
  const favorites = db.prepare(`
    select category, title
    from favorites
    where user_id = ?
    order by created_at desc
  `).all(req.userId)
  res.json({ favorites })
})

app.put('/api/favorites', requireAuth, (req: AuthRequest, res) => {
  const { category, title } = req.body
  if (!['hotel', 'ticket', 'place'].includes(category) || !isNonEmptyString(title)) {
    return badRequest(res, 'Некорректный элемент избранного')
  }
  db.prepare(`
    insert into favorites (id, user_id, category, title, created_at)
    values (?, ?, ?, ?, ?)
    on conflict(user_id, category, title) do nothing
  `).run(crypto.randomUUID(), req.userId, category, title, nowIso())
  res.status(204).send()
})

app.delete('/api/favorites', requireAuth, (req: AuthRequest, res) => {
  const { category, title } = req.body
  if (!['hotel', 'ticket', 'place'].includes(category) || !isNonEmptyString(title)) {
    return badRequest(res, 'Некорректный элемент избранного')
  }
  db.prepare(
    'delete from favorites where user_id = ? and category = ? and title = ?',
  ).run(req.userId, category, title)
  res.status(204).send()
})

app.get('/api/trips', requireAuth, (req: AuthRequest, res) => {
  const rows = db.prepare(`
    select id, created_at, preferences, selections, generated_route
    from trips
    where user_id = ?
    order by created_at desc
  `).all(req.userId) as Array<Record<string, unknown>>
  res.json({
    trips: rows.map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      preferences: JSON.parse(String(row.preferences)),
      selections: JSON.parse(String(row.selections)),
      generatedRoute: row.generated_route ? JSON.parse(String(row.generated_route)) : undefined,
    })),
  })
})

app.post('/api/trips', requireAuth, (req: AuthRequest, res) => {
  const { preferences, selections, generatedRoute, id: requestedId } = req.body
  if (!preferences || !selections) return badRequest(res, 'Не хватает данных маршрута')
  if (!['hotel', 'ticket'].every((key) => isNonEmptyString(selections[key]))) {
    return badRequest(res, 'Для маршрута нужны жильё и билеты')
  }
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  const id = isNonEmptyString(requestedId) && uuidPattern.test(requestedId)
    ? requestedId
    : crypto.randomUUID()
  const createdAt = nowIso()
  db.prepare(`
    insert into trips (id, user_id, preferences, selections, generated_route, created_at)
    values (?, ?, ?, ?, ?, ?)
    on conflict(id) do update set
      preferences=excluded.preferences,
      selections=excluded.selections,
      generated_route=excluded.generated_route
  `).run(
    id,
    req.userId,
    JSON.stringify(preferences),
    JSON.stringify(selections),
    generatedRoute ? JSON.stringify(generatedRoute) : null,
    createdAt,
  )
  res.status(201).json({
    trip: { id, createdAt, preferences, selections, generatedRoute },
  })
})

app.delete('/api/trips/:id', requireAuth, (req: AuthRequest, res) => {
  db.prepare('delete from trips where id = ? and user_id = ?').run(req.params.id, req.userId)
  res.status(204).send()
})

function loadHistory(): HistoryTrip[] {
  const rows = db.prepare('select preferences from trips order by created_at desc limit 200').all() as Array<{ preferences: string }>
  const history: HistoryTrip[] = []
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.preferences) as Record<string, unknown>
      const interests = Array.isArray(parsed.interests)
        ? parsed.interests.filter((item): item is string => typeof item === 'string')
        : undefined
      history.push({
        city: typeof parsed.city === 'string' ? parsed.city : undefined,
        groupType: typeof parsed.groupType === 'string' ? parsed.groupType : undefined,
        interests,
        pace: typeof parsed.pace === 'string' ? parsed.pace : undefined,
      })
    } catch {
      // повреждённая запись не должна ломать подбор
    }
  }
  return history
}

app.post('/api/offers', async (req, res) => {
  const preferences = (req.body as { preferences?: TripPreferencesInput } | undefined)?.preferences
  if (!preferences) {
    badRequest(res, 'Нужны параметры поездки')
    return
  }

  const context = await collectContext(preferences)
  const ml = runMl(context, preferences, loadHistory())

  const eventSources = new Set<string>(['static'])
  if (context.events.some((event) => event.provider === 'culture')) eventSources.add('culture.ru')
  if (context.events.some((event) => event.provider === 'proculture')) eventSources.add('proculture')
  const ticketSources = new Set<string>()
  if (context.tickets.some((ticket) => ticket.priceSource === 'partner-api')) ticketSources.add('partner-api')
  if (context.tickets.some((ticket) => ticket.source === 'travelpayouts')) ticketSources.add('travelpayouts')
  if (context.tickets.some((ticket) => ticket.source === 'tutu-prices')) ticketSources.add('tutu-prices')
  if (context.tickets.some((ticket) => ticket.source === 'tutu-directions')) ticketSources.add('tutu-directions')

  res.json({
    tickets: ml.tickets,
    stays: ml.stays,
    notes: ml.contextNotes,
    sources: {
      ...context.sources,
      attractions: context.sources?.places ?? 'travel-db',
      tickets: ticketSources.size ? [...ticketSources].join('+') : 'unavailable',
      stays: context.stays.some((stay) => stay.priceSource === 'partner-api')
        ? 'partner-api'
        : context.stays.some((stay) => stay.priceSource === 'tutu-hotels')
          ? 'tutu-hotels'
          : 'unavailable',
      weather: 'climate-estimate',
      events: eventSources.size > 1 ? [...eventSources].filter((item) => item !== 'static').join('+') : 'static',
      ugc: context.ugc.length ? 'ugc' : 'unavailable',
    },
  })
})

app.get('/api/places', async (req, res) => {
  const city = typeof req.query.city === 'string' && req.query.city.trim()
    ? req.query.city.trim()
    : 'Санкт-Петербург'
  const result = await collectCityPlaces(city)
  res.json({
    city,
    places: result.places.slice(0, 60),
    sources: result.sources,
    notes: result.notes,
  })
})

app.get('/api/events', (req, res) => {
  const city = typeof req.query.city === 'string' && req.query.city.trim()
    ? req.query.city.trim()
    : 'Санкт-Петербург'
  const events = getCityEvents(city)
  const sources: Record<string, string> = {}
  if (events.some((event) => event.provider === 'culture')) sources.culture = 'culture.ru'
  if (events.some((event) => event.provider === 'proculture')) sources.proculture = 'proculture'
  res.json({
    city,
    events,
    sources,
  })
})

const SEARCH_ENRICHMENT_SYSTEM_PROMPT = [
  'Ты — агент формирования поисковой выдачи в приложении «Русин».',
  'Для каждой карточки верни примерный бюджет и оптимальную длительность, чтобы посмотреть всё самое интересное.',
  'Правила:',
  '1. Если в карточке уже есть budget или duration — сохрани существующие значения без изменений.',
  '2. Если значений нет — рассчитай реалистичную оценку:',
  '· Города: бюджет поездки на 1 человека (жильё, питание, базовые перемещения, основные билеты) в рублях, кратно 500/1000 ₽, строка формата «Бюджет ~18.000₽»; длительность в днях для главных достопримечательностей (2–3 дня, 3–5 дней, 4–5 дней и т.д.).',
  '· Достопримечательности и локации: бюджет посещения («Бюджет ~500₽» или «Бесплатно») и время (1–2 часа, 3–4 часа, 1 день).',
  '· События: бюджет участия/билета и продолжительность (часы/дни).',
  '3. Если данных для оценки мало — используй «Бюджет уточняется» и «1–2 часа» или консервативную оценку по категории и городу.',
  'Ориентиры для городов: Санкт-Петербург: Бюджет ~12.000₽ · 3–5 дней; Москва: Бюджет ~18.000₽ · 3–4 дня; Казань: Бюджет ~15.000₽ · 2–3 дня; Сочи: Бюджет ~22.000₽ · 4–5 дней; Владивосток: Бюджет ~20.000₽ · 3–4 дня; Калининград: Бюджет ~14.000₽ · 2–3 дня.',
  'Верни ТОЛЬКО валидный JSON без markdown и пояснений по схеме: {"items":[{"id": string, "budget": string, "duration": string}]}. Для каждого входного item верни ровно один элемент с тем же id.',
].join('\n')

const CITY_FALLBACK_META: Record<string, { budget: string; duration: string }> = {
  'Санкт-Петербург': { budget: 'Бюджет ~12.000₽', duration: '3–5 дней' },
  'Москва': { budget: 'Бюджет ~18.000₽', duration: '3–4 дня' },
  'Казань': { budget: 'Бюджет ~15.000₽', duration: '2–3 дня' },
  'Сочи': { budget: 'Бюджет ~22.000₽', duration: '4–5 дней' },
  'Владивосток': { budget: 'Бюджет ~20.000₽', duration: '3–4 дня' },
  'Калининград': { budget: 'Бюджет ~14.000₽', duration: '2–3 дня' },
}

function fallbackEnrichment(item: { title: string; category: string; city: string | null; description: string }) {
  const category = item.category.toLowerCase()
  if (category.includes('город')) {
    return CITY_FALLBACK_META[item.title]
      || (item.city ? CITY_FALLBACK_META[item.city] : undefined)
      || { budget: 'Бюджет ~15.000₽', duration: '3–4 дня' }
  }
  if (category.includes('событ')) {
    return { budget: 'Бюджет уточняется', duration: '1–2 часа' }
  }
  if (category.includes('достопримеч') || category.includes('локац')) {
    const free = /парк|сад|набереж|улиц|площад|сквер|тропа|природ|бесплат/i.test(
      `${item.title} ${item.category} ${item.description}`,
    )
    return { budget: free ? 'Бесплатно' : 'Бюджет ~500₽', duration: '1–2 часа' }
  }
  return { budget: 'Бюджет уточняется', duration: '1–2 часа' }
}

function normalizeEnrichmentBudget(value: unknown, fallback: string) {
  const text = smartText(value, 100)
  if (!text) return fallback
  if (/бесплат/i.test(text)) return 'Бесплатно'
  if (/уточня/i.test(text)) return 'Бюджет уточняется'
  const digits = text.replace(/[^\d]/g, '')
  if (digits) {
    const amount = Number(digits)
    if (Number.isFinite(amount) && amount > 0) {
      const rounded = amount >= 1000 ? Math.round(amount / 500) * 500 : Math.round(amount)
      const formatted = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
      return `Бюджет ~${formatted}₽`
    }
  }
  return /^бюджет/i.test(text) ? text : `Бюджет ${text}`
}

function normalizeEnrichmentDuration(value: unknown, fallback: string) {
  const text = smartText(value, 60)
  return (text || fallback).replace(/(\d)\s*[-–]\s*(\d)/g, '$1–$2')
}

const searchEnrichmentCache = new Map<string, {
  expiresAt: number
  value: { budget: string; duration: string; source: 'gigachat' | 'fallback' | 'existing' }
}>()
const SEARCH_ENRICHMENT_TTL_MS = 24 * 60 * 60 * 1000

app.post('/api/search/enrich', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const currentCity = smartText(body.city, 100) || 'Санкт-Петербург'
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 50) : []
  const items = rawItems.map((raw, index) => {
    const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
    return {
      id: smartText(value.id, 160) || `item-${index}`,
      title: smartText(value.title, 200),
      category: smartText(value.category, 80),
      city: smartNullableText(value.city, 100),
      description: smartText(value.description, 400),
      budget: smartNullableText(value.budget, 120),
      duration: smartNullableText(value.duration, 120),
    }
  }).filter((item) => item.title)
  if (!items.length) {
    res.json({ items: [] })
    return
  }

  const resolved = new Map<string, { budget: string; duration: string; source: 'gigachat' | 'fallback' | 'existing' }>()
  const pending: Array<{ item: typeof items[number]; cacheKey: string }> = []

  for (const item of items) {
    if (item.budget && item.duration) {
      resolved.set(item.id, { budget: item.budget, duration: item.duration, source: 'existing' })
      continue
    }
    const cacheKey = JSON.stringify([item.id, item.title, item.category, item.city, item.description, item.budget, item.duration])
    const cached = searchEnrichmentCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      resolved.set(item.id, cached.value)
      continue
    }
    pending.push({ item, cacheKey })
  }

  let parsed: Record<string, unknown> | null = null
  if (pending.length) {
    try {
      parsed = await callGigachatSearchEnrichment(
        SEARCH_ENRICHMENT_SYSTEM_PROMPT,
        JSON.stringify({ currentCity, items: pending.map(({ item }) => item) }, null, 2),
      )
    } catch (error) {
      console.error('Search enrichment LLM failed, using fallback', error)
    }
    const rawResult = parsed?.items
    const llmItems = Array.isArray(rawResult)
      ? rawResult.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      : []
    const byId = new Map<string, Record<string, unknown>>()
    for (const value of llmItems) {
      const id = smartText(value.id, 160)
      if (id) byId.set(id, value)
    }
    for (const { item, cacheKey } of pending) {
      const fallback = fallbackEnrichment(item)
      const candidate = byId.get(item.id)
        || llmItems.find((value) => smartText(value.title, 200).toLowerCase() === item.title.toLowerCase())
      const budget = item.budget || normalizeEnrichmentBudget(candidate?.budget, fallback.budget)
      const duration = item.duration || normalizeEnrichmentDuration(candidate?.duration, fallback.duration)
      const value = {
        budget,
        duration,
        source: candidate ? 'gigachat' as const : 'fallback' as const,
      }
      resolved.set(item.id, value)
      searchEnrichmentCache.set(cacheKey, { expiresAt: Date.now() + SEARCH_ENRICHMENT_TTL_MS, value })
    }
  }

  res.json({
    items: items.map((item) => ({
      id: item.id,
      ...(resolved.get(item.id) || { ...fallbackEnrichment(item), source: 'fallback' as const }),
    })),
  })
})

const SMART_SEARCH_SYSTEM_PROMPT = [
  'Ты — интеллектуальный поисковый агент и умный туристический помощник в приложении «Русин».',
  'Пользователь находится на главном экране. Текущий город и каталог приложения переданы в запросе пользователя.',
  'Помогай с путешествиями, туризмом и отдыхом: подбирай направления, рассказывай о городах, предлагай идеи и сценарии, учитывай бюджет и длительность.',
  'Если запрос не относится к путешествиям, туризму или отдыху — вежливо сообщи, что помощник специализируется на путешествиях, и предложи помочь с выбором направления.',
  'Для фактов из каталога (города, достопримечательности, локации, события, бюджет и длительность в карточках) опирайся на переданный каталог и не выдумывай отсутствующие объекты, цены и мероприятия.',
  'Для общих идей и фактов о городах можно использовать свои знания, но если данных недостаточно (например, конкретное закрытое мероприятие неизвестно) — явно укажи это и предложи альтернативы из каталога.',
  'Структурируй ответ: краткая рекомендация, варианты (города/места/события), ориентировочный бюджет и длительность, если они уместны или следуют из запроса, и предложение перейти к планированию маршрута.',
  'Учитывай контекст текущего местоположения пользователя и выбранную категорию, если она передана.',
  'Язык ответа — русский, дружелюбный, лаконичный.',
  'Верни ТОЛЬКО валидный JSON без markdown и пояснений по схеме: {"title": string, "summary": string, "variants": [{"title": string, "category": string, "description": string}], "budget": string|null, "duration": string|null, "canPlan": boolean, "insufficient": boolean, "offTopic": boolean}.',
].join('\n')

function smartText(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function smartNullableText(value: unknown, maxLength: number) {
  const text = smartText(value, maxLength)
  return text || null
}

function normalizeSmartSearchResponse(parsed: Record<string, unknown>) {
  const variants = Array.isArray(parsed.variants)
    ? parsed.variants.slice(0, 5).map((item) => {
      const value = item && typeof item === 'object' ? item as Record<string, unknown> : {}
      return {
        title: smartText(value.title, 160),
        category: smartText(value.category, 80) || undefined,
        description: smartText(value.description, 300) || undefined,
      }
    }).filter((item) => item.title)
    : []
  return {
    title: smartText(parsed.title, 160) || 'Ответ Русин AI',
    summary: smartText(parsed.summary, 1500),
    variants,
    budget: smartNullableText(parsed.budget, 120),
    duration: smartNullableText(parsed.duration, 120),
    canPlan: parsed.canPlan !== false,
    insufficient: Boolean(parsed.insufficient),
    offTopic: Boolean(parsed.offTopic),
    source: 'ai' as const,
  }
}

app.post('/api/ai/search', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const query = smartText(body.query, 500)
  if (!query) {
    badRequest(res, 'Пустой поисковый запрос')
    return
  }
  const city = smartText(body.city, 100) || 'Санкт-Петербург'
  const rawCatalog = Array.isArray(body.catalog) ? body.catalog.slice(0, 80) : []
  const catalog = rawCatalog.map((item) => {
    const value = item && typeof item === 'object' ? item as Record<string, unknown> : {}
    return {
      title: smartText(value.title, 160),
      category: smartText(value.category, 80),
      description: smartText(value.description, 300),
      city: smartText(value.city, 80) || undefined,
      tags: Array.isArray(value.tags)
        ? value.tags.slice(0, 8).map((tag) => smartText(tag, 60)).filter(Boolean)
        : [],
      budget: smartNullableText(value.budget, 120),
      duration: smartNullableText(value.duration, 120),
    }
  }).filter((item) => item.title)

  let parsed: Record<string, unknown> | null = null
  try {
    parsed = await callGigachatSmartSearch(
      SMART_SEARCH_SYSTEM_PROMPT,
      JSON.stringify({ query, currentCity: city, catalog }, null, 2),
    )
  } catch (error) {
    console.error('Smart search LLM failed, using local fallback', error)
  }

  if (!parsed) {
    res.json({ answer: null, source: 'local' })
    return
  }
  const response = normalizeSmartSearchResponse(parsed)
  if (!response.summary) {
    res.json({ answer: null, source: 'local' })
    return
  }
  res.json(response)
})

app.post('/api/ai/generate', async (req, res) => {
  const { preferences, selections } = req.body as {
    preferences?: TripPreferencesInput
    selections?: Record<string, unknown>
  }
  if (!preferences || !selections) {
    badRequest(res, 'Не хватает данных для генерации маршрута')
    return
  }

  const context = await collectContext(preferences)
  const ml = runMl(context, preferences, loadHistory())
  const risks = buildRiskNotes(context, preferences)
  const transfers = buildTransferInfo(ml.tickets)
  const budget = buildBudget(ml, context, preferences, ml.tickets, ml.stays)

  const prompt = buildPrompt(ml, context, preferences, selections, risks, budget)

  let llm = null
  let source: 'gigachat' | 'local' = 'local'
  try {
    llm = await callGigachatLlm(prompt)
    if (llm) source = 'gigachat'
  } catch (error) {
    console.error('LLM layer failed, using local composition', error)
  }

  const merged = mergeItinerary(llm, ml, context, preferences, selections, risks, transfers, budget)

  res.json({
    generated: merged,
    source,
    offers: { tickets: ml.tickets, stays: ml.stays },
    notes: ml.contextNotes,
  })
})

if (process.env.NODE_ENV === 'production') {
  const distDirectory = resolve(process.cwd(), 'dist')
  if (existsSync(distDirectory)) {
    app.use(express.static(distDirectory))
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next()
        return
      }
      res.sendFile(resolve(distDirectory, 'index.html'))
    })
  }
}

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'Endpoint не найден' })
    return
  }
  res.status(404).send('Not found')
})

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error)
  res.status(500).json({ error: 'Внутренняя ошибка сервера' })
})

const host = process.env.HOST || '0.0.0.0'

app.listen(port, host, () => {
  console.log(`Rusin API listening on http://${host}:${port}`)
  console.log(`SQLite database: ${databasePath}`)
})
