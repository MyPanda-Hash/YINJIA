const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:5173/', { timeout: 30000 })
try {
  await page.waitForFunction(() => !!document.querySelector('#app') && (document.querySelector('#app').children.length > 0), undefined, { timeout: 8000 })
} catch (e) { console.log('app still empty: ' + e.message) }
const info = await page.evaluate(async () => {
  const scripts = [...document.querySelectorAll('script')].map(s => s.src || '(inline)')
  const res = []
  for (const u of ['/src/main.js', '/src/App.vue']) {
    try { const r = await fetch(u); res.push({ u, status: r.status, len: (await r.text()).length }) } catch (e) { res.push({ u, err: e.message }) }
  }
  return {
    hash: location.hash,
    appHtml: document.querySelector('#app')?.innerHTML?.slice(0, 800),
    scripts,
    res,
    resources: performance.getEntriesByType('resource').slice(-30).map(r => ({ name: r.name, duration: r.duration, size: r.transferSize })),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-02.png' })
