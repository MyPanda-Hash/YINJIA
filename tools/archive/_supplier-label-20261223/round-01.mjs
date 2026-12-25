const task = await createTaskSpace('supplier-label-20261223-1205')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/scm/supplierPrint')
console.log(await page.evaluate(async () => {
  await import('/src/core/views/PanelxList.vue')
  window.print = () => { window.readyToPrint = true }
  return {hash:location.hash, rules:[...document.querySelectorAll('style')].flatMap(s => s.textContent.match(/@page\s*\{[^}]*\}/g) || []).slice(-12)}
}))
