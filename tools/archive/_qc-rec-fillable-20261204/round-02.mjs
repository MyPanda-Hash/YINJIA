// round-02: 三个数量格真打字 → 保存 → 重开页面 → 读值 + 查库（定位"填了存不下"）
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

const HEAD_SEL = '.qc-rec-sheet .qr-head-table'
const CELLS = {
  送检数量: HEAD_SEL + ' tbody tr:nth-child(3) td:nth-child(4)',
  合格数量: HEAD_SEL + ' tbody tr:nth-child(4) td:nth-child(2)',
  不合格数量: HEAD_SEL + ' tbody tr:nth-child(4) td:nth-child(4)',
  物料批次: HEAD_SEL + ' tbody tr:nth-child(2) td:nth-child(4)',
}

async function snap(tag) {
  return await page.evaluate((tag) => {
    const sheet = document.querySelector('.qc-rec-sheet')
    const inst = sheet && sheet.__vueParentComponent
    const head = inst ? JSON.parse(JSON.stringify(inst.props.head)) : null
    const rows = [...document.querySelectorAll('.qr-head-table tbody tr')].map((tr) =>
      [...tr.children].filter((td) => td.tagName === 'TD').map((td) => {
        const inp = td.querySelector('input')
        return inp ? inp.value : (td.innerText || '').trim()
      }))
    return { tag, rows, headValues: head ? {
      送检数量: head['送检数量'], 合格数量: head['合格数量'], 不合格数量: head['不合格数量'],
      文件编码: head['文件编码'], 检验依据: head['检验依据'],
      检验人: head['检验人'], 单据状态: head['单据状态'],
    } : null }
  }, tag)
}

function extract() {
  return page.evaluate(() => {
    const sheet = document.querySelector('.qc-rec-sheet')
    const inst = sheet && sheet.__vueParentComponent
    const head = inst ? JSON.parse(JSON.stringify(inst.props.head)) : null
    return {
      送检数量: head?.['送检数量'], 合格数量: head?.['合格数量'], 不合格数量: head?.['不合格数量'],
      文件编码: head?.['文件编码'], 检验依据: head?.['检验依据'], 单据状态: head?.['单据状态'],
    }
  })
}

console.log('before', JSON.stringify(await snap('before')))

// 真点、真打字（先清空再输入）
for (const [name, val] of [['送检数量', '100'], ['合格数量', '90'], ['不合格数量', '10']]) {
  const sel = CELLS[name]
  await page.click(sel, { timeout: 5000 })
  await page.waitForTimeout(200)
  await page.evaluate((sel) => {
    const inp = document.querySelector(sel + ' input')
    if (inp) { inp.select && inp.select() }
  }, sel)
  await page.keyboard.press('Control+A')
  await page.keyboard.type(val, { delay: 40 })
  await page.waitForTimeout(250)
  const v = await page.evaluate((sel) => {
    const inp = document.querySelector(sel + ' input')
    return inp ? inp.value : null
  }, sel)
  console.log('typed', name, '=>', v)
}
await page.waitForTimeout(400)
console.log('afterType', JSON.stringify(await extract()))

// 保存
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '保存')
  if (btn) btn.click()
  return !!btn
})
await page.waitForTimeout(5000)
const toasts = await page.evaluate(() => [...document.querySelectorAll('.el-message, .el-message-box__message')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()))
console.log('TOASTS', JSON.stringify(toasts))
console.log('afterSave', JSON.stringify(await extract()))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-02-saved.png', fullPage: false })

// 重开页面（重新从接口取）
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)
console.log('afterReload', JSON.stringify(await extract()))
console.log('rowsAfterReload', JSON.stringify((await snap('reload')).rows))
await page.screenshot({ path: OUT + '/round-02-reloaded.png', fullPage: false })
console.log('DONE')
