import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const sourceDir = process.argv[2]
  || process.env.TUTU_DATASET_SRC
  || 'C:\\Users\\moise\\.local\\share\\gigatool\\uploads\\ses_e5dc3a7dc8fffeb3lDPxlAXZL0qP\\msg_1a27a8b2eec001oAqfm0pi8kxdUK'
const outDir = path.resolve(process.cwd(), 'server', 'datasets')

function parseCsv(text, delimiter) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') {
      cell += char
    }
  }
  if (cell.length || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

function readTable(fileName, delimiter) {
  const text = fs.readFileSync(path.join(sourceDir, fileName), 'utf8').replace(/^\uFEFF/, '')
  return parseCsv(text, delimiter)
}

function toObjects(rows) {
  const header = rows[0].map((value) => value.trim())
  return rows.slice(1).filter((row) => row.some((value) => value.trim())).map((row) => {
    const record = {}
    for (let i = 0; i < header.length; i += 1) record[header[i]] = (row[i] ?? '').trim()
    return record
  })
}

function toNumber(value) {
  if (!value) return null
  const normalized = value.replace(/\s+/g, '').replace(',', '.')
  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function parsePrice(value) {
  if (!value) return null
  const match = value.match(/(-?[\d\s]+(?:[.,]\d+)?)\s*([A-Za-z]{3})?/)
  if (!match) return null
  const currency = (match[2] || 'RUB').toUpperCase()
  if (currency !== 'RUB') return null
  const amount = toNumber(match[1])
  return amount === null ? null : Math.round(amount * 100) / 100
}

function splitList(value) {
  return value ? value.split(';').map((item) => item.trim()).filter(Boolean) : []
}

const files = fs.readdirSync(sourceDir)
const normalizedFiles = files.map((name) => ({ raw: name, nfc: name.normalize('NFC') }))
const findFile = (test, label) => {
  const found = normalizedFiles.find((entry) => test(entry.nfc))
  if (!found) throw new Error(`Не найден файл выгрузки: ${label}`)
  return found.raw
}

const hotelsFile = findFile((name) => /^tutu_hotels_cpa\.csv$/i.test(name), 'tutu_hotels_cpa.csv')
const busFile = findFile((name) => name.includes('автобусы') && name.endsWith('.csv'), 'автобусы')
const railFile = findFile((name) => name.includes('Направления') && name.endsWith('.csv'), 'Направления ЖД')
const stationsFile = findFile((name) => name.includes('станц') && name.endsWith('.csv'), 'названия и ID станций')

const hotelsRows = toObjects(readTable(hotelsFile, ';'))
const hotelsByCity = {}
for (const row of hotelsRows) {
  const city = row['Destination name']
  if (!city) continue
  const record = {
    id: row['Property ID'],
    category: row.Category,
    name: row['Property name'],
    url: row['Final URL'],
    image: row['Image URL'] || null,
    price: parsePrice(row.Price),
    stars: toNumber(row['Star rating']),
    score: toNumber(row.Score),
    maxScore: toNumber(row['Max score']),
    address: row.Address || '',
    facilities: splitList(row.Facilities),
    roomTypes: splitList(row['Room types']),
    description: row.Description || '',
    country: row.Country || '',
  }
  if (!hotelsByCity[city]) hotelsByCity[city] = []
  hotelsByCity[city].push(record)
}

const railRows = toObjects(readTable(railFile, ','))
const rail = {}
let railEntries = 0
for (const row of railRows) {
  const fromName = row.from_station_name
  const toName = row.to_station_name
  if (!fromName || !toName) continue
  const hasTransfers = row.has_transfers === '1' || row.has_transfers.toLowerCase() === 'true' ? 1 : 0
  const tuple = [row.from_station_code, row.to_station_code, hasTransfers]
  if (!rail[fromName]) rail[fromName] = {}
  if (!rail[fromName][toName]) rail[fromName][toName] = []
  const list = rail[fromName][toName]
  const exists = list.some((item) => item[0] === tuple[0] && item[1] === tuple[1] && item[2] === tuple[2])
  if (!exists) {
    list.push(tuple)
    railEntries += 1
  }
}

const busRows = toObjects(readTable(busFile, ','))
const bus = {}
let busEntries = 0
for (const row of busRows) {
  const fromName = row.departure_city_name
  const toName = row.arrival_city_name
  if (!fromName || !toName) continue
  if (!bus[fromName]) bus[fromName] = {}
  const tuple = [row.departure_city_id, row.arrival_city_id]
  if (!bus[fromName][toName]) {
    bus[fromName][toName] = tuple
    busEntries += 1
  }
}

const stationRows = toObjects(readTable(stationsFile, ','))
const stations = {}
for (const row of stationRows) {
  if (!row.ID) continue
  stations[row.ID] = [row.Name, row['Name Rus']]
}

fs.mkdirSync(outDir, { recursive: true })
const outputs = [
  { file: 'tutu-hotels.json.gz', data: hotelsByCity },
  { file: 'tutu-rail-directions.json.gz', data: rail },
  { file: 'tutu-bus-directions.json.gz', data: bus },
  { file: 'tutu-stations.json.gz', data: stations },
]
for (const output of outputs) {
  const json = JSON.stringify(output.data)
  const gzipped = gzipSync(Buffer.from(json, 'utf8'), { level: 9 })
  const target = path.join(outDir, output.file)
  fs.writeFileSync(target, gzipped)
  console.log(`${output.file}: raw ${(json.length / 1024).toFixed(0)} KB -> gzip ${(gzipped.length / 1024).toFixed(0)} KB`)
}

console.log(JSON.stringify({
  hotelCities: Object.keys(hotelsByCity).length,
  hotels: hotelsRows.length,
  railFromCities: Object.keys(rail).length,
  railEntries,
  busFromCities: Object.keys(bus).length,
  busEntries,
  stations: Object.keys(stations).length,
}, null, 2))
