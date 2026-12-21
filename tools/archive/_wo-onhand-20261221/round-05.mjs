const task = await useTaskSpace('wo-onhand-20261221-1453')
const page = task.page('p1')
console.log(await page.evaluate(()=>({
  count:performance.getEntriesByType('resource').length,
  stock:performance.getEntriesByType('resource').filter(e=>e.name.includes('scheduled')).map(e=>new URL(e.name).pathname),
  row:document.querySelector('.order-bom-details .stock')?.outerHTML,
  button:document.querySelector('.stock-tools')?.innerText
})))
console.log((await page.snapshot()).split('\n').filter(line => /刷新现存量|切换语言/.test(line)))
