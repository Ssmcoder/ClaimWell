import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
const load = (f) => readFileSync(f, 'utf8')

test('shared text is bounded, unreadable in the cache, usable after worker restart, and consumed once', async () => {
  const store = new Map()
  let now = 1800000000000
  const origin = 'https://app.test'
  const cache = {
    async keys() {
      return [...store.keys()].map((url) => ({ url }))
    },
    async put(key, response) {
      store.set(key, response)
    },
    async delete(key) {
      return store.delete(key.url ?? key)
    },
    async match(key) {
      return store.get(key)?.clone()
    },
  }
  const start = () => {
    const handlers = {}
    runInNewContext(load('public/sw.js'), {
      self: { addEventListener: (type, fn) => (handlers[type] = fn) },
      caches: { open: async () => cache },
      crypto: globalThis.crypto,
      location: { origin },
      Response,
      Blob,
      FormData,
      URL,
      Uint8Array,
      Date: { now: () => now },
      setTimeout: () => {},
    })
    return handlers
  }
  const share = async (size, header) => {
    const f = new FormData()
    f.set('text', 'trial selection')
    if (size) f.set('image', new Blob([new Uint8Array(size)], { type: 'image/png' }), 'test.png')
    const request = new Request(origin + '/receive', { method: 'POST', body: f })
    if (header) request.headers.set('Content-Length', header)
    else request.headers.delete('Content-Length')
    return new Promise((resolve) => start().fetch({ request, respondWith: resolve }))
  }
  const receive = (key) =>
    new Promise((resolve) =>
      start().message({ origin, data: { key }, ports: [{ postMessage: resolve }], waitUntil: () => {} }),
    )
  const token = (response) => new URL(response.headers.get('Location')).hash.slice(10)
  const first = await share(32)
  assert.equal(first.status, 303)
  assert.equal(store.size, 1)
  const [url, stored] = [...store][0]
  assert.ok(!url.includes('trial selection'))
  assert.ok(!(await stored.clone().text()).includes('trial selection'))
  const key = token(first)
  const values = await Promise.all([receive(key), receive(key)])
  assert.equal(values.filter(Boolean).length, 1)
  assert.equal(values.find(Boolean).text, 'trial selection')
  assert.equal(values.find(Boolean).image.size, 32)
  assert.equal(store.size, 0)
  const next = token(await share(0))
  now += 60001
  assert.equal(await receive(next), null)
  assert.equal(store.size, 0)
  assert.equal((await share(9000001)).status, 413)
  assert.equal((await share(0, 'invalid')).status, 413)
  assert.equal(store.size, 0)
})
test('extension persists across suspension, writes before navigation, and refuses other tabs and expired selections', async () => {
  const session = {}
  let now = 50000
  const app = 'http://127.0.0.1:8743/#check'
  const store = {
    async get(key) {
      return key === null ? { ...session } : { [key]: session[key] }
    },
    async set(obj) {
      Object.assign(session, obj)
    },
    async remove(key) {
      for (const k of [key].flat()) delete session[k]
    },
  }
  const start = () => {
    const listeners = {}
    const event = (k) => ({ addListener: (fn) => (listeners[k] = fn) })
    const chrome = {
      storage: { session: store },
      contextMenus: { onClicked: event('click') },
      runtime: { onInstalled: event('install'), onMessage: event('read') },
      tabs: {
        onRemoved: event('removed'),
        create: async () => ({ id: 15 }),
        update: async (id, { url }) => {
          assert.equal(url, app)
          assert.equal(session.cw_15.text, 'demo')
        },
      },
    }
    runInNewContext(load('extension/menu.js'), { chrome, setTimeout: () => {}, Date: { now: () => now } })
    return listeners
  }
  const open = () => start().click({ menuItemId: 'check', selectionText: 'demo' })
  const read = (id, where = app) =>
    new Promise((resolve) => {
      const ok = start().read({ type: 'claimwell-ready' }, { frameId: 0, tab: { id }, url: where }, resolve)
      if (!ok) resolve(null)
    })
  await open()
  assert.equal(await read(14), null)
  assert.equal(await read(15, 'https://example.org'), null)
  assert.equal((await read(15)).text, 'demo')
  assert.equal(await read(15), null)
  await open()
  now += 16000
  assert.equal(await read(15), null)
})
test('delayed editor accepts selection in Hindi and Odia only after consent', async () => {
  for (const label of ['स्वास्थ्य दावा', 'ସ୍ୱାସ୍ଥ୍ୟ ଦାବି']) {
    let observer,
      area,
      permission = false,
      updated = false
    class Area {
      isConnected = true
      get value() {
        return this.v || ''
      }
      set value(v) {
        this.v = v
      }
      dispatchEvent(e) {
        updated = e.type === 'input'
      }
      focus() {}
    }
    const environment = {
      location: { origin: 'http://127.0.0.1:8743', hash: '#check' },
      document: {
        title: 'ClaimWell',
        querySelector: (selector) => (selector.includes('data-claimwell-input') ? area : null),
      },
      chrome: { runtime: { sendMessage: async () => ({ text: 'selection' }) } },
      HTMLTextAreaElement: Area,
      Event,
      MutationObserver: class {
        constructor(f) {
          observer = f
        }
        disconnect() {}
        observe() {}
      },
      setTimeout: () => {},
      confirm: () => permission,
    }
    for (permission of [false, true]) {
      area = undefined
      runInNewContext(load('extension/receive.js'), environment)
      area = new Area()
      area.label = label
      observer()
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal(updated, permission)
      assert.equal(area.value, permission ? 'selection' : '')
    }
  }
})
