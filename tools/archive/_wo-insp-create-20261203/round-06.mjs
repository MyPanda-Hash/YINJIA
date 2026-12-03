const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')

const picked = await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')]
    .find((e) => e.offsetParent !== null && (e.textContent || '').trim().startsWith('A-32-32 '))
  if (!opt) return 'no-option'
  opt.click()
  return (opt.textContent || '').trim()
})
console.log('picked: ' + picked)
await page.waitForTimeout(2500)

const qty = await page.evaluate(() => {
  const item = [...document.querySelectorAll('.el-form-item')].find((e) => (e.textContent || '').includes('生产数量'))
  const input = item && item.querySelector('input')
  if (!input) return 'no-input'
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(input, '10')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  input.dispatchEvent(new Event('blur', { bubbles: true }))
  return { value: input.value, productName: (document.querySelector('.el-form') || {}).innerText && document.querySelector('.el-form').innerText.replace(/\s+/g, ' ').slice(0, 300) }
})
console.log('qty: ' + JSON.stringify(qty))
await page.waitForTimeout(800)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r06-before-submit.png', fullPage: true })

const btn = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').replace(/\s+/g, ' ').includes('提交生成工单'))
  if (!b) return 'no-btn'
  b.click()
  return 'clicked'
})
console.log('submit: ' + btn)
await page.waitForTimeout(6000)
const after = await page.evaluate(() => ({
  hash: location.hash,
  messages: [...document.querySelectorAll('.el-message, .el-message-box, .el-notification')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 6),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
}))
console.log(JSON.stringify(after, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r06-after-submit.png', fullPage: true })
