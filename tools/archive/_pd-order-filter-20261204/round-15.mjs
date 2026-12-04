// 第 15 轮:造数后验证 —— 该单每行都已收满(全部完成)时,默认(includeDone=false)必须看不到
const task = await taskSpace('rail-sort-inspect')
const page = task.page('p1')
const DOC = 'YJ-20261012-07'
const out = await page.evaluate(async (doc) => {
  const tok = localStorage.getItem('mes_token') || ''
  const q = async (includeDone, pageNo = 1) => {
    const r = await fetch('/api/px/voucherFlow/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', condition: {}, pageNo, pageSize: 50, includeDone }),
    })
    const j = await r.json()
    const list = j.data?.list || []
    const hit = list.find((d) => d['编号'] === doc)
    return {
      sum: list.length,
      present: !!hit,
      lines: hit ? (hit.detail?.items || []).map((it) => ({
        行号: it['行号'] ?? it['源单行号'], 已完成: it['已完成'], 剩余: it['剩余数量'],
      })) : [],
    }
  }
  return { includeDone_TRUE: await q(true), includeDone_FALSE: await q(false) }
}, DOC)
console.log('单据:', DOC)
console.log(JSON.stringify(out, null, 2))
