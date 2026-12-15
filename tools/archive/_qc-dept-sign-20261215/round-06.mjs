const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.click('text=YINJIA-MES·测试库')
const setVal = async (sel, v) => {
  await page.evaluate(({ sel, v }) => {
    const el = document.querySelector(sel)
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, { sel, v })
}
await setVal('input[placeholder="请输入登录账号"]', 'admin')
await setVal('input[placeholder="请输入登录密码"]', '123456')
await page.click('loc=role:button[name="进入系统"]')
try { await page.waitForFunction(() => !location.hash.includes('login') && !!document.querySelector('.el-menu'), undefined, { timeout: 15000 }) } catch (e) { console.log('login wait: ' + e.message) }
await page.goto('http://127.0.0.1:5173/#/panelx/list/QC_SCP', { timeout: 30000 })
try { await page.waitForFunction(() => document.body.innerText.includes('试产材料使用申请单'), undefined, { timeout: 12000 }) } catch (e) { console.log('page wait: ' + e.message) }
const info = await page.evaluate(() => ({
  hash: location.hash,
  body: document.body.innerText.slice(0, 1500),
  buttons: [...document.querySelectorAll('button')].map((e) => (e.textContent || '').trim()).filter(Boolean).slice(0, 40),
  hasSheet: !!document.querySelector('.approval-sheet'),
  rows: [...document.querySelectorAll('.el-table__row')].length,
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-06.png' })
