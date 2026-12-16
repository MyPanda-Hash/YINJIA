const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')

// 填 3 个部门会签:签名 + 年/月/日
const values = ['张三', '2026', '12', '11', '李四', '2026', '12', '12', '王五', '2026', '12', '13']
await page.evaluate((vals) => {
  const ins = [...document.querySelectorAll('.q-dept-sign input')]
  if (ins.length !== 12) throw new Error('expected 12 dept sign inputs, got ' + ins.length)
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  ins.forEach((el, i) => {
    setter.call(el, vals[i])
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}, values)
await page.waitForFunction(() => {
  const ins = [...document.querySelectorAll('.q-dept-sign input')]
  return ins.length === 12 && ins[0].value === '张三' && ins[11].value === '13'
}, undefined, { timeout: 5000 })
console.log('filled:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value))))

await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button, .el-button, [role=button]')]
  const b = btns.find((e) => (e.textContent || '').replace(/\s+/g, ' ').trim() === '保存')
  if (!b) throw new Error('save button not found')
  b.click()
})
try {
  await page.waitForFunction(() => {
    const t = document.body.innerText
    return t.includes('保存成功') || t.includes('已保存') || document.querySelectorAll('.el-table__row').length >= 3
  }, undefined, { timeout: 10000 })
} catch (e) { console.log('save wait: ' + e.message) }
const out = await page.evaluate(() => ({
  body: document.body.innerText.slice(0, 1200),
  rows: [...document.querySelectorAll('.el-table__row')].map(r => (r.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 8),
  signValues: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  dialogs: [...document.querySelectorAll('.el-message, .el-notification')].map(e => (e.textContent || '').trim()),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-10.png' })
