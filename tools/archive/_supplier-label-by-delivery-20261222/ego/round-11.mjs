const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const scripts = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean))
console.log('scripts=', JSON.stringify(scripts))
const hit = scripts.find((s) => s.includes('PanelxList-'))
if (hit) {
  const r = await page.fetch(hit.replace(/^https?:\/\/[^/]+/, ''))
  console.log('chunk status=', r.status, 'len=', (r.body || '').length)
  console.log('has delivery-title=', (r.body || '').includes('已打印送货单（可据此打材料码）'))
  console.log('has inputMax- minified?=', (r.body || '').includes('inputMaxOf'))
  console.log('has be-copy labels?=', (r.body || '').includes('printDeliveryLabels'))
}
console.log('perf=', JSON.stringify(await page.evaluate(() => performance.getEntriesByType('resource').map((x) => x.name).filter((n) => /PanelxList|index-/.test(n)).slice(-10))))
