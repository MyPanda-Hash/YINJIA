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
  const raw = async (token, panelCode, keyword, pageSize) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return { total: d.totalSize, list: d.list || [] };
  };
  const p = await login("YJ");
  const res = await raw(p, "PURCHASE_IN", "PI-2026-12", 60);
  const rows = res.list.map((x) => [
    x["单据编号"], x["单据日期"], x["供应商"], x["来源"], x["来源单号"], x["是否已转ERP"], x["ERP单号"],
  ].map((v) => (v === undefined || v === null ? "" : String(v))).join(" | "));
  const cnt = {};
  for (const x of res.list) cnt[x["来源"] || "(空)"] = (cnt[x["来源"] || "(空)"] || 0) + 1;
  return { total: res.total, 来源分布: cnt, rows };
});
console.log(JSON.stringify(out, null, 2));
