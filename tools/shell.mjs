import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const read = (path) => readFileSync('dist/' + path)
const files = readdirSync('dist/assets')
  .filter((name) => /\.(css|js|woff2)$/.test(name) && !name.includes('local.worker'))
  .map((s) => '/assets/' + s)
const version = createHash('sha256')
  .update(read('index.html'))
  .update(read('semantic/index.json'))
  .update(read('semantic/mini.bin'))
  .update(read('sw.js'))
  .update(read('microphone.js'))
  .digest('hex')
  .slice(0, 16)
writeFileSync(
  'dist/sw.js',
  read('sw.js').toString().replace('REVISION', version).replace('/* FILES */[]', JSON.stringify(files)),
)
