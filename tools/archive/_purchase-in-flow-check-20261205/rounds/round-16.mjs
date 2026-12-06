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
  const q = async (token, panelCode, keyword, pageSize = 8) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return {
      total: d.totalSize,
      rows: (d.list || []).slice(0, pageSize).map((x) =>
        [x["单据编号"], x["单据日期"], x["存货编码"], x["存货"], x["规格型号"], x["实收数量"], x["供应商"], x["审核人"], x["制单人"]].join(" | ")),
    };
  };
  const p = await login("YJ");
  const r = {};
  for (const kw of ["酒精", "Y-P-A", "HEDP", "硅胶粉300", "硅胶粉500", "Y-GL-300400", "Y-GL-500800"]) {
    r["采购入库明细_" + kw] = await q(p, "PURCHASE_IN_DETAIL", kw);
  }
  return r;
});
console.log(JSON.stringify(out, null, 2));
