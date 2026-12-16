const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:5173/#/panelx/list/QC_BHCP', { timeout: 30000 })
await page.waitForFunction(() => [...document.querySelectorAll('.as-side-btn')].some((e) => (e.textContent || '').trim() === '新增'), undefined, { timeout: 12000 })
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((e) => (e.textContent || '').trim() === '新增')
  b.click()
})
try { await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12, undefined, { timeout: 12000 }) } catch (e) { console.log('input wait: ' + e.message) }
const vals = ['周一', '2026', '12', '09', '周二', '2026', '12', '10', '周三', '2026', '12', '11']
await page.evaluate((v) => {
  const ins = [...document.querySelectorAll('.q-dept-sign input')]
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  ins.forEach((el, i) => { setter.call(el, v[i]); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })
}, vals)
await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12 && document.querySelector('.q-dept-sign input').value === '周一', undefined, { timeout: 5000 })
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((e) => (e.textContent || '').trim() === '保存')
  if (!b) throw new Error('保存 button not found')
  b.click()
})
try { await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12 && document.querySelectorAll('.q-dept-sign input')[11].value === '11', undefined, { timeout: 4000 }) } catch (e) { console.log('save wait: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  title: document.title,
  count: document.querySelectorAll('.q-dept-sign input').length,
  vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  heads: [...document.querySelectorAll('.q-dept-sub-head')].map(e => (e.innerText || '').replace(/\s+/g, ' ').trim()),
})), null, 2))
await page.evaluate(() => { const el = document.querySelector('.q-dept'); if (el) el.scrollIntoView({ block: 'center' }) })
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-26.png' })
