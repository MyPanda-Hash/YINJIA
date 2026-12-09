// round-19:直接按构建产物名取 chunk(目录里就是它),扫新代码标记
const task = await taskSpace(16)
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const names = ['assets/PanelxList-UuhKBgj1.js']
  const res = {}
  for (const n of names) {
    const r = await fetch('/' + n)
    const text = r.ok ? await r.text() : ''
    res[n] = {
      status: r.status,
      bytes: text.length,
      hasRemarkCell: text.includes('pup-remark'),
      hasDblHint: text.includes('双击行添加备注'),
      hasGiftTotal: text.includes('赠品合计'),
      hasRemarkPrompt: text.includes('备注会印在送货单该行'),
      hasRemarkPayload: text.includes('备注: String('),
    }
  }
  return res
})
console.log(JSON.stringify(out, null, 2))
