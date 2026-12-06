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
  const pull = async (token, qs) => {
    const j = await get("/api/sys/usageLog?" + qs + "&page=1&size=1000", token);
    const d = (j && j.data) || {};
    return { total: d.total, rows: d.rows || [] };
  };
  const brief = (x) => `${(x.createdAt || "").slice(5, 19)} | ${x.panelName || "(登录)"} | ${x.actionName || "-"} | ${x.docNo || "-"} | ${x.realName}(${x.userName})`;
  const p = await login("YJ");
  const t = await login("YJ_TEST");
  const report = {};
  for (const [ledger, token] of [["正式", p], ["测试", t]]) {
    const res = await pull(token, "start=2026-11-15&end=2026-12-06");
    const pickPanel = res.rows.filter((x) => /领料/.test(x.panelName || ""));
    const sccl = res.rows.filter((x) => /SCLL/i.test((x.docNo || "") + (x.actionName || "") + (x.panelName || "")));
    const byPanel = {};
    for (const x of res.rows) {
      const k = (x.panelName || "(登录)") + " / " + (x.actionName || "-");
      byPanel[k] = (byPanel[k] || 0) + 1;
    }
    report[ledger] = {
      期间总记录: res.total,
      领料面板条数: pickPanel.length,
      领料面板明细: pickPanel.slice(0, 20).map(brief),
      SCLL命中: sccl.slice(0, 20).map(brief),
      面板动作TOP: Object.entries(byPanel).sort((a, b) => b[1] - a[1]).slice(0, 10),
    };
  }
  return report;
});
console.log(JSON.stringify(out, null, 2));
