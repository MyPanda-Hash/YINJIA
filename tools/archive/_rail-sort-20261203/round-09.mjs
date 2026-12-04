// 第 9 轮:用接口把「排序真的生效」量出来 —— 时间倒序 vs 未处理优先 分组边界
// 判据(用户口径):未处理 = 不是已审核 或 未转ERP;两者都成立才算「已处理」,必须全部沉到后面。
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

const res = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || '';
  const q = async (body) => {
    const r = await fetch('/api/px/queryFormDataList', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode: 'PURCHASE_IN', pageNo: 1, pageSize: 100, condition: {}, ...body }),
    });
    const j = await r.json();
    return { total: j.data?.totalSize, rows: j.data?.list || [] };
  };
  const processed = (d) => String(d['单据状态'] || '') === '已审核' && String(d['是否已转ERP'] || '') === '是';
  const shape = (rows) => {
    const flags = rows.map((d) => (processed(d) ? 'P' : 'U'));       // P=已处理 U=未处理
    const firstP = flags.indexOf('P');
    const lastU = flags.lastIndexOf('U');
    return {
      n: rows.length,
      processed: flags.filter((f) => f === 'P').length,
      pending: flags.filter((f) => f === 'U').length,
      firstProcessedAt: firstP,
      pattern: flags.join(''),
      // 未处理优先的判据:所有 U 都在所有 P 之前(firstP === -1 表示整页都未处理)
      grouped: firstP === -1 || firstP > lastU,
    };
  };
  const a = await q({});
  const b = await q({ sortMode: 'pending' });
  return {
    time: { total: a.total, ...shape(a.rows), head: a.rows.slice(0, 3).map((d) => `${d['编号']}|${d['单据日期']}|${d['单据状态']}|${d['是否已转ERP'] || '空'}`) },
    pending: { total: b.total, ...shape(b.rows), head: b.rows.slice(0, 3).map((d) => `${d['编号']}|${d['单据日期']}|${d['单据状态']}|${d['是否已转ERP'] || '空'}`),
               tail: b.rows.slice(-3).map((d) => `${d['编号']}|${d['单据日期']}|${d['单据状态']}|${d['是否已转ERP'] || '空'}`) },
  };
});
console.log(JSON.stringify(res, null, 2));
