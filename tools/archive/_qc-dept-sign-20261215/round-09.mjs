const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
let clickInfo = null
try {
  clickInfo = await page.click('loc=role:button[name="新增"]', { timeout: 5000 })
} catch (e) {
  console.log('role click failed: ' + e.message)
  try { await page.click('text=新增') } catch (e2) { console.log('text click failed: ' + e2.message) }
}
try {
  await page.waitForFunction(() => document.querySelectorAll('.q-dept-sign input').length > 0, undefined, { timeout: 8000 })
} catch (e) { console.log('input wait: ' + e.message) }
const info = await page.evaluate(() => ({
  hash: location.hash,
  dialogs: [...document.querySelectorAll('.el-message-box, .el-dialog')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200)),
  signInputs: [...document.querySelectorAll('.q-dept-sign')].map((e) => ({ html: e.outerHTML.slice(0, 900), inputs: [...e.querySelectorAll('input')].map((i) => ({ v: i.value, cls: i.className })) })),
  no: (document.querySelector('.as-docno, .as-docno-input')?.textContent || '') + '|' + (document.querySelector('.as-docno-input')?.value || ''),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-09.png' })
