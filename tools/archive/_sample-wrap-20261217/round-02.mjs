const task = await useTaskSpace('sample-wrap-20261217')
const page = task.page('p1')

console.log((await page.snapshot()).slice(-1750))
console.log(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.as-panel-RD_SAMPLE_EXT tr:has(.sg-td)')]
  return {rows: rows.length, fields: rows.map(r => [...r.querySelectorAll('textarea')].map(e => [e.value.length, e.clientHeight, e.scrollHeight])), html: rows[0]?.querySelector('textarea')?.outerHTML.slice(0,270)}
}))
