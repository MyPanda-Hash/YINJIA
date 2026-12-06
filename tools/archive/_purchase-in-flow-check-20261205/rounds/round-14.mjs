const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/dashboard", { timeout: 40000 });
await page.waitForTimeout(3000);

const out = await page.evaluate(async () => {
  const login = async (factory) => {
    const r = await fetch("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userName: "admin", password: "123456", factory }),
    });
    const j = await r.json();
    return j.data && j.data.token;
  };
  const q = async (token, panelCode, keyword, pageSize) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    const list = d.list || [];
    return {
      code: j.code, msg: j.msg, total: d.totalSize,
      rows: list.slice(0, pageSize).map((x) => {
        const o = {};
        for (const k of ["单据编号", "单据日期", "物料编码", "物料名称", "批号", "供应商名称", "单据状态", "数量", "仓库", "单据类型", "创建人", "创建时间", "审核人"]) {
          if (x[k] !== undefined && x[k] !== null && x[k] !== "") o[k] = x[k];
        }
        return Object.keys(o).length ? o : x;
      }),
    };
  };
  const p = await login("YJ");
  return {
    page: location.href,
    采购入库明细_酒精: await q(p, "PURCHASE_IN_DETAIL", "酒精", 6),
    采购入库明细_YPA: await q(p, "PURCHASE_IN_DETAIL", "Y-P-A", 6),
    采购入库明细_HEDP: await q(p, "PURCHASE_IN_DETAIL", "HEDP", 6),
    采购入库单_12月: await q(p, "PURCHASE_IN", "2026-12", 8),
    送料暂收单_12月: await q(p, "QC_RECV", "2026-12", 8),
    来料检验单_12月: await q(p, "QC_INSP", "2026-12", 8),
  };
});
console.log(JSON.stringify(out, null, 2));
