// 第 6 轮:用页面里现存的令牌直接打接口,确认后端到底认不认这个会话
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const out = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || '';
  const call = async (url, opt = {}) => {
    try {
      const r = await fetch(url, { ...opt, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) } });
      const text = await r.text();
      return { status: r.status, body: text.slice(0, 300) };
    } catch (e) { return { status: -1, body: String(e).slice(0, 300) }; }
  };
  return {
    userinfo: await call('/api/auth/userinfo'),
    panel: await call('/api/px/queryFormDataList', {
      method: 'POST',
      body: JSON.stringify({ panelCode: 'PURCHASE_IN', pageNo: 1, pageSize: 3, condition: {} }),
    }),
  };
});
console.log(JSON.stringify(out, null, 2));
