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
  const q = async (token, panelCode, keyword, pageSize = 5) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    const list = (d.list || []).slice(0, pageSize);
    return { total: d.totalSize, rows: list.map((x) => x) };
  };
  const KEYS = ["存货编码", "存货名称", "物料编码", "物料名称", "材料编码", "材料名称", "规格型号", "单位",
    "单据编号", "单号", "单据日期", "单据状态", "供应商", "数量", "实收数量", "审核人", "领用人",
    "仓库", "批号", "批次号", "采购订单号", "是否已转ERP", "ERP单号", "来源", "来源单号", "可用库存", "现存量"];
  const fmt = (o) => {
    const parts = [];
    for (const k of KEYS) {
      const v = o[k];
      if (v !== undefined && v !== null && v !== "" && typeof v !== "object") parts.push(k + "=" + v);
      if (parts.length >= 9) break;
    }
    return parts.join(" | ");
  };
  const p = await login("YJ");
  const panels = [
    ["INV", "物料档案"],
    ["PU_ORDER_DETAIL", "采购订单行"],
    ["QC_RECV", "送料暂收"],
    ["QC_INSP", "来料检验"],
    ["PURCHASE_IN_DETAIL", "采购入库行"],
    ["STOCK_STATUS", "库存"],
    ["MATERIAL_OUT_DETAIL", "领料明细"],
  ];
  const codes = ["P-E", "Y-P-E", "Y-P-A", "Y-GL-300400"];
  const res = {};
  for (const code of codes) {
    res[code] = {};
    for (const [panel, label] of panels) {
      const r = await q(p, panel, code);
      res[code][label] = { total: r.total, rows: r.rows.map(fmt) };
    }
  }
  return res;
});
console.log(JSON.stringify(out, null, 2));
