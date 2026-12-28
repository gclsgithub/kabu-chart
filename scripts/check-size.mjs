import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const LIMIT_KB = 120
const file = new URL('../packages/ui/dist/kabu-chart.js', import.meta.url)
const sizeKb = gzipSync(readFileSync(file)).length / 1024
console.log(`gzip 后 ${sizeKb.toFixed(1)}KB，上限 ${LIMIT_KB}KB`)
if (sizeKb > LIMIT_KB) process.exit(1)
