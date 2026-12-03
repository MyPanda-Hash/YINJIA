// 第 13 轮:接口级对比 includeDone=true/false —— 证明「全部完成」的单确实被默认剔除
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const out = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || ''
  const q = async (includeDone, pageNo) => {
    const r = await fetch('/api/px/voucherFlow/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({
        sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', condition: {}, pageNo, pageSize: 20, includeDone,
      }),
    })
    const j = await r.json()
    const list = j.data?.list || []
    return {
      nos: list.map((d) => d['编号']),
      // 每张单里"还有可加行"的条数(>0 = 可加入)
      pickable: list.map((d) => (d.detail?.items || []).filter((it) => !it['已完成']).length),
      allDoneDocs: list.filter((d) => (d.detail?.items || []).length > 0
        && (d.detail.items || []).every((it) => it['已完成'])).map((d) => d['编号']),
      sum: list.length,
    }
  }
  const pages = [1, 2, 3, 4, 5]
  const withDone = []
  for (const p of pages) withDone.push(await q(true, p))
  const noDone = []
  for (const p of pages) noDone.push(await q(false, p))
  return {
    includePageSum: withDone.map((x) => x.sum),
    excludePageSum: noDone.map((x) => x.sum),
    // 「不过滤」时出现的"每行都已完成"的单(前 5 页)
    allDoneDocsInList: withDone.flatMap((x) => x.allDoneDocs).slice(0, 10),
    allDoneCount: withDone.flatMap((x) => x.allDoneDocs).length,
    // 默认(剔除)时这些单还在不在
    stillThere: (() => {
      const all = new Set(noDone.flatMap((x) => x.nos))
      return withDone.flatMap((x) => x.allDoneDocs).filter((no) => all.has(no))
    })(),
  }
})
console.log(JSON.stringify(out, null, 2))
