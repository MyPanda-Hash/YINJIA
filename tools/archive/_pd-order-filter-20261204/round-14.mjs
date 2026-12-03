// 第 14 轮:全量扫候选(includeDone=true),找出「每行都已全部完成」的单,再看默认(剔除)时是否消失
const task = await taskSpace('rail-sort-inspect')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || ''
  const q = async (includeDone, pageNo, pageSize = 50) => {
    const r = await fetch('/api/px/voucherFlow/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({
        sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', condition: {}, pageNo, pageSize, includeDone,
      }),
    })
    const j = await r.json()
    return j.data || {}
  }
  const first = await q(true, 1, 50)
  const rawTotal = Number(first.rawTotalSize) || 0
  const pages = Math.min(80, Math.ceil(rawTotal / 50) + 1)
  const withDone = new Map()
  const allDone = []
  for (let p = 1; p <= pages; p++) {
    const d = await q(true, p, 50)
    for (const doc of d.list || []) {
      const items = doc.detail?.items || []
      withDone.set(doc['编号'], true)
      if (items.length && items.every((it) => it['已完成'])) allDone.push(doc['编号'])
    }
  }
  const noFilterDocs = new Set()
  for (let p = 1; p <= pages; p++) {
    const d = await q(false, p, 50)
    for (const doc of d.list || []) noFilterDocs.add(doc['编号'])
  }
  return {
    rawTotal,
    scannedPages: pages,
    docsWithDoneFlag: withDone.size,
    allDoneCount: allDone.length,
    allDoneSample: allDone.slice(0, 10),
    // 默认(includeDone=false)时这些"全部完成"的单还在不在
    allDoneStillVisible: allDone.filter((no) => noFilterDocs.has(no)).slice(0, 10),
    excludedTotal: withDone.size - noFilterDocs.size,
  }
})
console.log(JSON.stringify(out, null, 2))
