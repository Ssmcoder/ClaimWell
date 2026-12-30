const app = 'http://127.0.0.1:8743/#check'
const storage = chrome.storage.session
const consumed = new Set()
const drop = (key) => storage.remove(key).catch(() => {})
async function sweep() {
  const rows = await storage.get(null)
  const expired = Object.keys(rows).filter((k) => k.startsWith('cw_') && rows[k]?.until <= Date.now())
  if (expired.length) await drop(expired)
}
void sweep().catch(() => {})
chrome.runtime.onInstalled.addListener(() =>
  chrome.contextMenus.create({
    id: 'check',
    title: 'Review selection in ClaimWell',
    contexts: ['selection'],
  }),
)
chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== 'check' || !info.selectionText || info.selectionText.length > 16000) return
  let key
  try {
    // Install the one-use session entry before navigation can run the receiver.
    const tab = await chrome.tabs.create({ url: 'about:blank' })
    key = 'cw_' + tab.id
    await storage.set({ [key]: { text: info.selectionText, until: Date.now() + 15000 } })
    setTimeout(() => drop(key), 15000)
    await chrome.tabs.update(tab.id, { url: app })
  } catch {
    if (key) await drop(key)
  }
})
chrome.tabs.onRemoved.addListener((id) => void drop('cw_' + id))
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (
    sender.url !== app ||
    m?.type !== 'claimwell-ready' ||
    sender.frameId !== 0 ||
    !Number.isInteger(sender.tab?.id)
  )
    return
  const key = 'cw_' + sender.tab.id
  if (consumed.has(key)) {
    reply(null)
    return
  }
  consumed.add(key)
  storage
    .get(key)
    .then(async (data) => {
      const item = data[key]
      await storage.remove(key)
      reply(item && item.until > Date.now() ? { text: item.text } : null)
    })
    .catch(() => reply(null))
    .finally(() => consumed.delete(key))
  return true
})
