// round-52.mjs — 诊断:提交按钮为什么没弹确认框(看 task 进度与按钮 disabled)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(300)
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const r = await fetch('/api/px/mix/task?orderNo=GD-2026-11-0007&lineNo=5', { headers: { Authorization: 'Bearer ' + token } })
  const j = JSON.parse(await r.text())
  const btn = document.querySelector('.mp-foot-btn')
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    taskStatus: r.status,
    进度: j?.data?.进度,
    明细: (j?.data?.明细 || []).map((l) => ({ 编码: l.物料编号, 应投: l.应投, 实投: l.实投, 已确认: l.已确认 })),
    按钮: btn ? txt(btn) : '',
    按钮disabled: btn ? (btn.disabled || btn.classList.contains('is-disabled')) : null,
    提示: txt(document.querySelector('.mp-foot-note') || {}),
  }
})
console.log(JSON.stringify(out, null, 2))
