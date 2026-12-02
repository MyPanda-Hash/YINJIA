const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const all = [...document.querySelectorAll('body *')]
  const hits = all.filter(el => {
    const t = (el.textContent || '').trim()
    return t && t.length < 40 && (t.includes('工厂') || t.includes('测试库') || t.includes('正式') || t.includes('YJ'))
  }).slice(0, 30)
  return hits.map(el => ({ tag: el.tagName, cls: el.className && String(el.className).slice(0,80), text: (el.textContent||'').replace(/\s+/g,' ').trim() }))
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-01-home.png' })
