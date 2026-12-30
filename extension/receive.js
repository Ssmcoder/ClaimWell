if (location.origin === 'http://127.0.0.1:8743' && location.hash === '#check') {
  let done = false
  const findArea = () => document.querySelector('textarea[data-claimwell-input="1"]')
  const show = async (area) => {
    if (done || !area) return
    done = true
    const m = await chrome.runtime.sendMessage({ type: 'claimwell-ready' }).catch(() => null)
    if (
      !m?.text ||
      !area.isConnected ||
      area.value ||
      area.readOnly ||
      !document.title.startsWith('ClaimWell')
    )
      return
    if (
      !confirm(
        'Place your selected text in the local ClaimWell editor? Remove private details before checking.',
      )
    )
      return
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, m.text)
    area.dispatchEvent(new Event('input', { bubbles: true }))
    area.focus()
  }
  const existing = findArea()
  if (existing) void show(existing)
  else {
    const obs = new MutationObserver(() => {
      const el = findArea()
      if (el) {
        obs.disconnect()
        void show(el)
      }
    })
    obs.observe(document.body, { childList: true, subtree: true })
    setTimeout(() => obs.disconnect(), 14500)
  }
}
