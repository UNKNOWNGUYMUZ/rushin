import 'dotenv/config'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import crypto from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import express, { type NextFunction, type Request, type Response } from 'express'
import { existsSync } from 'node:fs'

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
            { time: '15:00', title: 'Экскурсия или музей', duration: '15:00–17:30 · 2 ч 30 мин', description: 'Основная культурная точка дня по выбранным интересам.', transfer: 'Уточнить вход и способ доступа заранее.' },
            { time: '18:30', title: 'Свободный вечер', duration: '18:30–20:00 · 1 ч 30 мин', description: 'Спокойный ужин или прогулка без обязательных задач.', transfer: 'Без обязательных переездов.' },
          ],
    })),
    bookings: {
      hotel: selections.hotel,
      ticket: selections.ticket,
      excursion: selections.excursion,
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
  res.setHeader(
    'Set-Cookie',
    `${cookieName}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure ? '; Secure' : ''}`,
  )
}

app.get('/api/health', (_req, res) => {
  db.prepare('select 1').get()
  res.json({ ok: true, database: 'sqlite' })
})

const partnerCatalog = [
  {
    category: 'hotel',
    name: 'Booking.com',
    url: process.env.PARTNER_HOTELS_URL || 'https://www.booking.com/',
  },
  {
    category: 'ticket',
    name: 'Туту',
    url: process.env.PARTNER_TICKETS_URL || 'https://www.tutu.ru/',
  },
  {
    category: 'excursion',
    name: 'Tripster',
    url: process.env.PARTNER_EXCURSIONS_URL || 'https://experience.tripster.ru/',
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
  category: 'hotel' | 'ticket' | 'excursion'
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
    const base = process.env.YANDEX_TRAVEL_URL || 'https://travel.yandex.ru/'
    const url = new URL(base)
    appendSearchParam(url, 'text', payload.city)
    appendSearchParam(url, 'checkin', payload.startDate)
    appendSearchParam(url, 'checkout', payload.endDate)
    const marker = process.env.TRAVELPAYOUTS_MARKER
    if (marker) appendSearchParam(url, 'marker', marker)
    return url.toString()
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

  const base = process.env.PARTNER_EXCURSIONS_URL || 'https://experience.tripster.ru/'
  const url = new URL(base)
  appendSearchParam(url, 'q', payload.city)
  const marker = process.env.TRAVELPAYOUTS_MARKER
  if (marker) appendSearchParam(url, 'marker', marker)
  return url.toString()
}

app.post('/api/partners/search', (req, res) => {
  const payload = req.body as PartnerSearchPayload
  if (!['hotel', 'ticket', 'excursion'].includes(payload.category)) {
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

  db.prepare(`
    insert into trip_preferences (
      user_id, city, start_date, end_date, adults, children, group_type, interests,
      pace, transport_modes, walking_distance, daily_budget, wishes, accessibility, updated_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(user_id) do update set
      city=excluded.city, start_date=excluded.start_date, end_date=excluded.end_date,
      adults=excluded.adults, children=excluded.children, group_type=excluded.group_type,
      interests=excluded.interests, pace=excluded.pace, transport_modes=excluded.transport_modes,
      walking_distance=excluded.walking_distance, daily_budget=excluded.daily_budget,
      wishes=excluded.wishes, accessibility=excluded.accessibility, updated_at=excluded.updated_at
  `).run(
    req.userId, value.city, value.startDate, value.endDate, value.adults, value.children,
    value.groupType, JSON.stringify(value.interests), value.pace,
    JSON.stringify(value.transportModes), value.walkingDistance, value.dailyBudget,
    value.wishes, value.accessibility, nowIso(),
  )
  res.status(204).send()
})

app.get('/api/preferences', requireAuth, (req: AuthRequest, res) => {
  const row = db.prepare(`
    select city, start_date, end_date, adults, children, group_type, interests, pace,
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
  if (!['hotel', 'ticket', 'excursion', 'place'].includes(category) || !isNonEmptyString(title)) {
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
  if (!['hotel', 'ticket', 'excursion', 'place'].includes(category) || !isNonEmptyString(title)) {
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
  if (!['hotel', 'ticket', 'excursion'].every((key) => isNonEmptyString(selections[key]))) {
    return badRequest(res, 'Для маршрута нужны жильё, билеты и экскурсия')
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

app.post('/api/ai/generate', async (req, res) => {
  const { preferences, selections, query } = req.body
  if (!preferences || !selections) return badRequest(res, 'Не хватает данных для генерации маршрута')

  const apiKey = process.env.YANDEX_API_KEY
  const folderId = process.env.YANDEX_FOLDER_ID
  const modelUri = process.env.YANDEX_MODEL_URI ||
    `gpt://${folderId || 'folder-id'}/yandexgpt/latest`

  if (!apiKey || !folderId) {
    res.json({
      generated: buildDemoItinerary(preferences, selections),
      source: 'demo',
    })
    return
  }

  const prompt = [
    'Ты — планировщик путешествий по России.',
    'Верни только валидный JSON без markdown.',
    'Формат: {"summary": string, "routeTitle": string, "routeSubtitle": string, "days": [{"index": number, "dateLabel": string, "weekdayLabel": string, "title": string, "theme": string, "paceLabel": string, "distanceLabel": string, "transportLabel": string, "stops": [{"time": string, "title": string, "duration": string, "description": string, "transfer": string}]}]}.',
    'Сделай маршрут подробным: по отдельному section на каждый день, минимум 4 и максимум 6 практичных stop в день.',
    'Для каждой stop дай время начала, длительность, практичное описание и transfer-переезд с примером расстояния или транспорта.',
    'Учитывай темп, интересы, пожелания, доступность, состав компании и даты; не выдумывай точные цены или факты о работе объектов.',
    'Если точное время посещения неизвестно, укажи примерный интервал и фразу «уточнить у объекта».',
    `Предпочтения: ${JSON.stringify(preferences)}.`,
    `Выбранные услуги: ${JSON.stringify(selections)}.`,
    isNonEmptyString(query) ? `Дополнительный запрос пользователя: ${query}.` : '',
  ].join('\n')

  try {
    const response = await fetch(
      'https://llm.api.cloud.yandex.net/foundationModels/v1/completion',
      {
        method: 'POST',
        headers: {
          'Authorization': `Api-Key ${apiKey}`,
          'Content-Type': 'application/json',
          'x-folder-id': folderId,
        },
        body: JSON.stringify({
          modelUri,
          completionOptions: {
            stream: false,
            temperature: 0.4,
            maxTokens: 2500,
          },
          messages: [
            {
              role: 'system',
              text: 'Создавай практичный маршрут по России и выводи только JSON.',
            },
            { role: 'user', text: prompt },
          ],
        }),
      },
    )

    if (!response.ok) {
      const detail = await response.text()
      console.error('Yandex AI generation failed.', response.status, detail)
      res.json({
        generated: buildDemoItinerary(preferences, selections),
        source: 'demo',
      })
      return
    }

    const data = await response.json() as {
      result?: { alternatives?: Array<{ message?: { text?: string } }> }
    }
    const text = data.result?.alternatives?.[0]?.message?.text
    if (!text) throw new Error('Yandex AI returned an empty response')
    const generated = parseGeneratedJson(text)
    if (!isNonEmptyString(generated.summary) || !Array.isArray(generated.days)) {
      throw new Error('Yandex AI returned invalid itinerary JSON')
    }

    res.json({ generated: normalizeGeneratedRoute(generated), source: 'yandex' })
  } catch (error) {
    console.error(error)
    res.json({
      generated: buildDemoItinerary(preferences, selections),
      source: 'demo',
    })
  }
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

app.listen(port, '127.0.0.1', () => {
  console.log(`Rusин API listening on http://127.0.0.1:${port}`)
  console.log(`SQLite database: ${databasePath}`)
})
