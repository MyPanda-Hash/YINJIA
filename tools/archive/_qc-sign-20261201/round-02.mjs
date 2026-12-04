// round-02.mjs — QC_JJF（紧急放行通知单）：新增草稿 → 看编制/责任人/部门勾选 → 填责任人 + 勾选 → 保存
const task = await taskSpace('qc-sign-per-section-20261201')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_JJF', { timeout: 30000 })
await page.waitForTimeout(4500)

const btnTexts = () => {
  return [...document.querySelectorAll('button,.as-side-btn,.el-button')]
    .map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

let st = await page.evaluate((fnBody) => {
  const pick = (sel) => [...document.querySelectorAll(sel)].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim())
  return {
    hash: location.hash,
    listCount: (document.body.innerText.match(/共有数据[:：]\s*\d+\s*条/) || [''])[0],
    signItems: pick('.q-signitem'),
    checks: [...document.querySelectorAll('.q-dept .q-checks')].map((c) => ({
      cls: c.className,
      items: [...c.querySelectorAll('.q-check')].map((x) => x.innerText.trim()),
    })),
    inputs: [...document.querySelectorAll('.q-sign-input input')].map((i) => ({ v: i.value, ro: i.readOnly, dis: i.disabled })),
    btns: [...document.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  }
})
console.log('before', JSON.stringify(st, null, 2))

// 点「新增」
const clicked = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === '新增')
  if (!b) return false
  b.click()
  return true
})
console.log('click 新增 =', clicked)
await page.waitForTimeout(5000)

st = await page.evaluate(() => {
  const pick = (sel) => [...document.querySelectorAll(sel)].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim())
  return {
    text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
    signItems: pick('.q-signitem'),
    signInputs: [...document.querySelectorAll('.q-sign-input input')].map((i) => ({ v: i.value, ro: i.readOnly, dis: i.disabled })),
    checks: [...document.querySelectorAll('.q-dept .q-checks')].map((c) => ({ cls: c.className, items: [...c.querySelectorAll('.q-check')].map((x) => x.innerText.trim()) })),
    docno: (document.body.innerText.match(/JJF-\d{4}-\d{2}-\d{4}/) || [''])[0],
  }
})
console.log('after 新增', JSON.stringify(st, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-qc-sign-20261201/round-02.png' })
