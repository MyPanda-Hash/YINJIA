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
  const q = async (token, panelCode, keyword, pageSize = 4) => {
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
  const res = {};
  for (const code of ["Y-P-E", "Y-P-A", "Y-GL-300400"]) {
    const st = await q(p, "STOCK_STATUS", code, 4);
    const po = await q(p, "PU_ORDER", code, 3);
    res[code] = {
      库存行: st.list.map((x) => JSON.stringify(x).slice(0, 260)),
      订单行: po.list.map((x) => {
        const o = {};
        for (const k of Object.keys(x)) {
          if (/执行|入库|关闭|数量|预计到货/.test(k) && x[k] !== null && x[k] !== "" && typeof x[k] !== "object") o[k] = x[k];
        }
        o["单据编号"] = x["单据编号"];
        o["单据日期"] = x["单据日期"];
        return JSON.stringify(o).slice(0, 300);
      }),
    };
  }
  return res;
});
console.log(JSON.stringify(out, null, 2));
