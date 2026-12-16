const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const vals = ['孙一', '2026', '12', '06', '孙二', '2026', '12', '07', '孙三', '2026', '12', '08']
await page.evaluate((v) => {
  const ins = [...document.querySelectorAll('.q-dept-sign input')]
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  ins.forEach((el, i) => { setter.call(el, v[i]); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })
}, vals)
await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input')[0]?.value === '孙一', undefined, { timeout: 5000 })
const before = await page.evaluate(() => document.querySelectorAll('.q-dept-sign input').length)
console.log('before save inputs', before)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((e) => (e.textContent || '').trim() === '保存')
  b.click()
})
try {
  await page.waitForFunction(() => {
    const t = document.body.innerText
    return t.includes('不能为空') || t.includes('失败') || t.includes('成功') || document.querySelector('.el-message') || document.querySelector('.el-dialog')
  }, undefined, { timeout: 5000 })
} catch (e) { console.log('no toast/dialog: ' + e.message) }
const out = await page.evaluate(() => ({
  msgs: [...document.querySelectorAll('.el-message, .el-notification, .el-message-box, .el-dialog')].map(e => ({ cls: e.className, text: (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) })),
  vals: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  body: document.body.innerText.slice(-500),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-28.png' })
