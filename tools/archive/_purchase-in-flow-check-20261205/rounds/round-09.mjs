const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");

const out = await page.evaluate(async () => {
  const login = async (factory) => {
    const r = await fetch("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userName: "admin", password: "123456", factory }),
    });
    const j = await r.json();
    return j.data && j.data.token;
  };
  const get = async (url, token) => (await fetch(url, { headers: { Authorization: "Bearer " + token } })).json();
  const p = await login("YJ");
  const t = await login("YJ_TEST");
  const pull = async (token, qs) => {
    const j = await get("/api/sys/usageLog?" + qs + "&page=1&size=500", token);
    const d = (j && j.data) || {};
    return { total: d.totalSize !== undefined ? d.totalSize : d.total, list: d.list || [] };
  };
  const brief = (x) => ({
    t: (x.created_at || x.createdAt || "").slice(0, 19), user: x.user_name || x.userName, real: x.real_name || x.realName,
    panel: x.panel_name || x.panelName, act: x.action_name || x.actionName, doc: x.doc_no || x.docNo, ip: x.ip,
  });
  const report = {};
  for (const [ledger, token] of [["正式", p], ["测试", t]]) {
    const all = await pull(token, "start=2026-11-01&end=2026-12-06");
    const pick = all.list.filter((x) => /领料|领用|出库/.test((x.panel_name || x.panelName || "")));
    const byPanel = {};
    for (const x of all.list) {
      const k = (x.panel_name || x.panelName || "(登录)") + " / " + (x.action_name || x.actionName || "");
      byPanel[k] = (byPanel[k] || 0) + 1;
    }
    const sccl = all.list.filter((x) => /SCLL/i.test(x.doc_no || x.docNo || "") || /SCLL/i.test(x.action_name || ""));
    report[ledger] = {
      总记录: all.total,
      领料相关: { 条数: pick.length, 明细: pick.slice(0, 25).map(brief) },
      SCLL命中: sccl.slice(0, 20).map(brief),
      面板动作TOP: Object.entries(byPanel).sort((a, b) => b[1] - a[1]).slice(0, 12),
    };
  }
  return report;
});
console.log(JSON.stringify(out, null, 2));
