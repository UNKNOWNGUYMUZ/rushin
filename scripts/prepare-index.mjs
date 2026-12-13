import { readFileSync, writeFileSync } from 'node:fs'

writeFileSync('index.html', readFileSync('index.source.html'))
