const task = await useTaskSpace('selfmade-hash-20261217-01')
const page = task.page('p1')
console.log(await page.evaluate(async () => {
  const paths = [...new Set(performance.getEntriesByType('resource').map(r=>r.name).filter(x=>x.includes('/src/i18n/index.js')))]
  const results = []
  for (const path of paths) {
    const { i18n, ensureLocalePack, tt } = await import(path)
    const original = i18n.global.locale.value
    try {
      for (const lang of ['en','ja']) {
        await ensureLocalePack(lang)
        i18n.global.locale.value = lang
        await new Promise(requestAnimationFrame)
        results.push([path,lang,tt('主批次不能包含 #'),document.querySelector('.sm-print-dialog .sm-error')?.textContent])
      }
    } finally { i18n.global.locale.value = original }
  }
  return results
}))
