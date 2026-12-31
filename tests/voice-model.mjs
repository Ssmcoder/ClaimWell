import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { assetRange } from '../src/assetRange.ts'

async function fixture() {
  const store = new Map(), requests = []
  const cache = {
    async put(k, r) { store.set(k, r.clone()) },
    async match(k) { return store.get(k)?.clone() },
    async keys() { return Array.from(store.keys(), url => ({ url })) },
    async delete(req) { store.delete(req.url || req) },
  }
  const origin = 'https://voice.test'
  const data = new Uint8Array(1048584).fill(3)
  const sha = createHash('sha256').update(data).digest('hex')
  let fail = true
  const source = stripTypeScriptTypes(readFileSync('src/download.ts','utf8'))
    .replace(/^import .*assetRange.*$/m, '').replaceAll('export ', '')
  const load = runInNewContext(source + '\nstartDownloads(1, true); weights', {
    self: { postMessage() {}, setTimeout },
    crypto, Response, AbortController, Uint8Array, assetRange, clearTimeout,
    setTimeout: fn => fn(),
    location: { origin },
    caches: { open: async () => cache },
    fetch: async (url, { headers }) => {
      const [start, end] = headers.Range.slice(6).split('-').map(Number)
      requests.push(start)
      if (start && fail) throw Error('lost connection')
      return new Response(data.slice(start, end+1), {
        status: 206, headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length },
      })
    },
  })
  const get = () => load(new URL(origin + '/model'), sha)
  await assert.rejects(get(), /lost connection/)
  assert.equal(store.size, 1)
  fail = false
  requests.length = 0
  return { store, get, data, requests }
}

test('retry resumes an interrupted speech pack, verifies it and removes partial ranges', async () => {
  const { get, data, requests, store } = await fixture()
  const bytes = new Uint8Array(await (await get()).arrayBuffer())
  assert.deepEqual(requests, [1048576])
  assert.deepEqual(bytes, data)
  assert.equal(store.size, 1)
  assert.ok(!Array.from(store.keys())[0].includes('/part/'))
})

test('tampered partial speech pack is rejected and discarded before inference', async () => {
  const { get, store } = await fixture()
  const [key] = store.keys()
  store.set(key, new Response(new Uint8Array(1048576), { headers: store.get(key).headers }))
  await assert.rejects(get(), /integrity/)
  assert.equal(store.size, 0)
})
