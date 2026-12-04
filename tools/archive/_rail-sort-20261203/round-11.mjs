// 第 11 轮:复测「时间倒序」是否稳定(第 10 轮 A 步出现过 0 条,要排掉是不是我的改动导致)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const api = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || '';
  const q = async (body) => {
    const r = await fetch('/api/px/queryFormDataList', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode: 'PURCHASE_IN', pageNo: 1, pageSize: 5, condition: {}, ...body }),
    });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, code: j.code, msg: j.message, total: j.data?.totalSize, n: (j.data?.list || []).length };
  };
  return { noMode: await q({}), time: await q({ sortMode: 'time' }), bad: await q({ sortMode: 'nonsense' }) };
});
console.log(JSON.stringify(api, null, 2));
