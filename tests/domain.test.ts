import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBudget, mergeItinerary } from '../server/llmLayer.ts'
import { rankAttractions } from '../server/mlLayer.ts'

const hermitage = {
  id: 'spb-hermitage',
  city: 'Санкт-Петербург',
  title: 'Эрмитаж',
  category: 'Музеи',
  openHours: '11:00–18:00',
  seasonality: 'круглый год',
  ticketPrice: 500,
  currency: 'RUB',
  lat: 59.9398,
  lng: 30.3146,
  durationMin: 180,
  indoor: true,
  accessibility: 'partial',
}

const park = {
  id: 'spb-summer-garden',
  city: 'Санкт-Петербург',
  title: 'Летний сад',
  category: 'Парки',
  openHours: '10:00–21:00',
  seasonality: 'круглый год',
  ticketPrice: 0,
  currency: 'RUB',
  lat: 59.9451,
  lng: 30.3342,
  durationMin: 90,
  indoor: false,
  accessibility: 'full',
}

const ml = {
  ranked: [],
  days: [
    {
      index: 1,
      date: '2027-06-12',
      title: 'День 1',
      theme: 'Музеи',
      totalMinutes: 180,
      distanceKm: 0,
      weatherNote: 'sunny',
      stops: [
        {
          attraction: hermitage,
          arriveBy: '10:00',
          durationMin: 180,
          ticketPrice: 500,
          logiсticNote: 'в помещении',
        },
      ],
    },
  ],
  tickets: [],
  stays: [],
  contextNotes: [],
  budgetPlan: { perDay: 5000, attractions: 500, food: 1800, remainder: 2700 },
  collaborativeMatches: 0,
}

const context = {
  city: 'Санкт-Петербург',
  origin: 'Москва',
  startDate: '2027-06-12',
  endDate: '2027-06-12',
  days: 1,
  attractions: [hermitage, park],
  ugc: [],
  weather: [{ date: '2027-06-12', condition: 'sunny', tempMin: 16, tempMax: 25, precipitationChance: 10 }],
  events: [],
  tickets: [],
  stays: [],
  unavailable: [],
}

const preferences = {
  city: 'Санкт-Петербург',
  startDate: '2027-06-12',
  endDate: '2027-06-12',
  adults: 2,
  children: 0,
  groupType: 'Вдвоём',
  interests: ['Музеи'],
  pace: 'Сбалансированно',
  transportModes: ['Пешком'],
  walkingDistance: '5-10 км',
  dailyBudget: 5000,
  wishes: '',
  accessibility: 'Без ограничений',
}

const budget = {
  total: 5000,
  currency: 'RUB' as const,
  tickets: null,
  stays: null,
  attractions: 500,
  food: 1800,
  foodIsEstimate: true,
  transport: null,
  note: 'x',
}

test('mergeItinerary accepts LLM text only when stop id matches', () => {
  const llm = {
    mode: 'ai',
    summary: 's',
    routeTitle: 't',
    days: [
      {
        index: 1,
        title: 'd',
        stops: [
          {
            id: 'spb-hermitage',
            time: '11:00',
            title: 'Эрмитаж',
            duration: '2 ч',
            description: 'AI описание',
            transfer: 'AI переезд',
          },
        ],
      },
    ],
  }
  const merged = mergeItinerary(llm as never, ml as never, context as never, preferences as never, {}, [], [], budget)
  assert.equal(merged.days[0].stops[0].description, 'AI описание')
  assert.equal(merged.days[0].stops[0].id, 'spb-hermitage')
})

test('mergeItinerary rejects LLM stop with unknown id', () => {
  const llm = {
    mode: 'ai',
    summary: 's',
    routeTitle: 't',
    days: [
      {
        index: 1,
        title: 'd',
        stops: [
          {
            id: 'unknown-id',
            time: '11:00',
            title: 'Эрмитаж',
            duration: '2 ч',
            description: 'Выдуманное описание',
            transfer: 'x',
          },
        ],
      },
    ],
  }
  const merged = mergeItinerary(llm as never, ml as never, context as never, preferences as never, {}, [], [], budget)
  assert.notEqual(merged.days[0].stops[0].description, 'Выдуманное описание')
})

test('buildBudget marks food as estimate and unknown prices as null', () => {
  const result = buildBudget(ml as never, context as never, preferences as never, [], [])
  assert.equal(result.currency, 'RUB')
  assert.equal(result.foodIsEstimate, true)
  assert.equal(result.transport, null)
  assert.equal(result.tickets, null)
  assert.equal(result.stays, null)
})

test('rankAttractions ranks interest-matching object higher', () => {
  const { ranked } = rankAttractions(context as never, preferences as never, [])
  assert.equal(ranked[0].attraction.id, 'spb-hermitage')
})
