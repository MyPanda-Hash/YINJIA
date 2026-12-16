const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.waitForFunction(() => [...document.querySelectorAll('.as-side-btn')].some((e) => (e.textContent || '').trim() === '新增'), undefined, { timeout: 12000 })
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((e) => (e.textContent || '').trim() === '新增')
  b.click()
})
try { await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12, undefined, { timeout: 12000 }) } catch (e) { console.log('input wait: ' + e.message) }
const vals = ['陈一', '2026', '12', '01', '陈二', '2026', '12', '02', '陈三', '2026', '12', '03']
await page.evaluate((v) => {
  const ins = [...document.querySelectorAll('.q-dept-sign input')]
  if (ins.length !== 12) throw new Error('expected 12 inputs, got ' + ins.length)
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  ins.forEach((el, i) => { setter.call(el, v[i]); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })
}, vals)
await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length === 12 && document.querySelector('.q-dept-sign input').value === '陈一', undefined, { timeout: 5000 })
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((e) => (e.textContent || '').trim() === '保存')
  if (!b) throw new Error('保存 button not found')
  b.click()
})
try { await page.waitForFunction(() => [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value).join(',') === '陈一,2026,12,01,陈二,2026,12,02,陈三,2026,12,03', undefined, { timeout: 3000 }) } catch (e) { console.log('save verify wait: ' + e.message) }
const info = await page.evaluate(() => ({
  title: document.title,
  count: document.querySelectorAll('.q-dept-sign input').length,
  vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  heads: [...document.querySelectorAll('.q-dept-sub-head')].map(e => (e.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 4),
  rows: [...document.querySelectorAll('.el-table__row')].map(r => (r.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 4),
}))
console.log(JSON.stringify(info, null, 2))
await page.evaluate(() => { const el = document.querySelector('.q-dept'); if (el) el.scrollIntoView({ block: 'center' }) })
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-23.png' })
