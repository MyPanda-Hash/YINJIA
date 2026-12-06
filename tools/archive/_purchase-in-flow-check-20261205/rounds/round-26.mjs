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
  const q = async (token, panelCode, keyword, pageSize = 10) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return { total: d.totalSize, list: (d.list || []).slice(0, pageSize) };
  };
  const p = await login("YJ");
  const line = (x) => [x["单据日期"], x["单据编号"], x["单据类型"], x["业务类型"], x["存货"], x["批号"],
    "收入=" + (x["收入数量"] ?? ""), "发出=" + (x["发出数量"] ?? ""), "期末=" + (x["期末数量"] ?? ""), x["往来单位"]].join(" | ");
  const res = {};
  for (const code of ["Y-P-E", "Y-P-A", "Y-GL-300400"]) {
    const r = await q(p, "STOCK_LEDGER", code, 12);
    res[code] = { total: r.total, rows: r.list.map(line) };
  }
  return res;
});
console.log(JSON.stringify(out, null, 2));
