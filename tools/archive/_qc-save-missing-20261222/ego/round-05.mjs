const task = await useTaskSpace('qc-save-missing-20261222')
const page = task.page('p1')
const hit = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('.approval-layout *')].filter(el => el.children.length === 0 && (el.textContent || '').trim() === '新增')
  return nodes.map(el => ({ tag: el.tagName, cls: el.className, parent: el.parentElement?.className }))
})
console.log('新增 hits', JSON.stringify(hit))
await page.click('text=新增')
await page.waitForTimeout(3000)
console.log(await page.evaluate(() => ({
  route: location.hash,
  body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 700),
  conclusion: document.querySelector('.rs-conclusion textarea')?.value ?? null,
  inputs: [...document.querySelectorAll('.record-basics textarea, .rs-t textarea')].slice(0, 3).map(t => t.value),
  editable: !!document.querySelector('.rs-conclusion textarea'),
})))
console.log('last', (await page.snapshot()).split('\n').slice(-3).join('\n'))
