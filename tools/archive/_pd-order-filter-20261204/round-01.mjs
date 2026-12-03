// 探针:采购订单 / 销售订单 的单据状态分布(判断「已审核」这个过滤维度是否有区分度)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const out = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || '';
  const q = async (panelCode) => {
    const r = await fetch('/api/px/queryFormDataList', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode, pageNo: 1, pageSize: 500, condition: {} }),
    });
    const j = await r.json();
    const list = j.data?.list || [];
    const stat = {};
    for (const d of list) {
      const k = `${d['单据状态'] || '(空)'}|转ERP=${d['是否已转ERP'] || '空'}`;
      stat[k] = (stat[k] || 0) + 1;
    }
    return { total: j.data?.totalSize, got: list.length, stat };
  };
  return { PU_ORDER: await q('PU_ORDER'), SO_ORDER: await q('SO_ORDER') };
});
console.log(JSON.stringify(out, null, 2));
