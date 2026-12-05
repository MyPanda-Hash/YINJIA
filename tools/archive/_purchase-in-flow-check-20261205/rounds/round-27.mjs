const fs = await import("node:fs/promises");
const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/dashboard", { timeout: 40000 });
await page.waitForTimeout(3000);

const data = await page.evaluate(async () => {
  const login = async (factory) => {
    const r = await fetch("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userName: "admin", password: "123456", factory }),
    });
    const j = await r.json();
    return j.data && j.data.token;
  };
  const q = async (token, panelCode, keyword, pageSize = 500) => {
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

  const COLS = {
    INV: ["存货编码", "存货名称", "规格型号", "单位", "单据状态"],
    PU_ORDER_DETAIL: ["单据编号", "单据日期", "物料编码", "物料名称", "规格型号", "单位", "数量", "单价", "金额", "供应商", "单据状态", "数据来源"],
    QC_RECV: ["单号", "单据日期", "供应商", "来料性质", "批次号", "采购订单号", "单据状态", "审核人", "审核时间"],
    QC_INSP: ["单据编号", "单据日期", "供应商", "单据状态", "审核人", "审核时间"],
    PURCHASE_IN_DETAIL: ["单据编号", "单据日期", "存货编码", "存货", "规格型号", "计量单位", "实收数量", "单价", "金额", "供应商", "审核人", "来源", "来源单号"],
    STOCK_STATUS: ["存货编码", "存货", "仓库", "批次号", "累计入库量", "累计出库量", "现存量(主)", "金蝶数量", "差异数量", "金蝶同步时间"],
    MATERIAL_OUT_DETAIL: ["单据编号", "单据日期", "材料编码", "材料名称", "材料规格", "数量", "计量单位", "领用人", "审核人"],
    STOCK_LEDGER: ["单据日期", "单据编号", "单据类型", "业务类型", "存货", "批号", "收入数量", "发出数量", "期末数量", "往来单位"],
  };
  const pick = (row, cols) => cols.map((k) => {
    const v = row[k];
    return v === undefined || v === null ? "" : (typeof v === "object" ? "" : v);
  });
  const itemsText = (row) => {
    const it = row.detail && row.detail.items;
    if (!Array.isArray(it)) return "";
    return it.map((x) => [x["物料编码"], x["物料名称"], x["数量"], x["计量单位"], x["批次号"]].filter(Boolean).join(" ")).join("; ");
  };
  const MERGE = [
    { no: "①", jd: "P-E", mes: "Y-P-E", name: "95%酒精", unit: "桶", kws: ["Y-P-E", "P-E"] },
    { no: "③", jd: "Y-P-A", mes: "Y-P-A", name: "2-膦酸基-1,2，4-三羟酸丁烷（PBTCA）", unit: "kg", kws: ["Y-P-A"] },
    { no: "⑤", jd: "Y-GL-300400", mes: "Y-GL-300400", name: "硅胶粉300-400目", unit: "kg", kws: ["Y-GL-300400"] },
  ];
  const PANELS = [
    ["INV", "物料档案"], ["PU_ORDER_DETAIL", "采购订单行"], ["QC_RECV", "送料暂收单"],
    ["QC_INSP", "来料检验单"], ["PURCHASE_IN_DETAIL", "采购入库明细"],
    ["STOCK_STATUS", "库存(kucun)"], ["MATERIAL_OUT_DETAIL", "领料明细"], ["STOCK_LEDGER", "库存台账"],
  ];
  const out = [];
  for (const m of MERGE) {
    const blocks = {};
    for (const [panel, label] of PANELS) {
      const seen = new Set();
      const rows = [];
      for (const kw of m.kws) {
        const r = await q(p, panel, kw);
        for (const row of r.list) {
          const key = row.id !== undefined && row.id !== null ? panel + ":" + row.id : null;
          if (key && seen.has(key)) continue;
          if (key) seen.add(key);
          const rec = { cols: COLS[panel], values: pick(row, COLS[panel]) };
          const extra = itemsText(row);
          if (extra) { rec.cols = rec.cols.concat("明细"); rec.values = rec.values.concat(extra); }
          rows.push(rec);
        }
      }
      blocks[label] = { total: rows.length, rows };
    }
    out.push({ 行号: m.no, 金蝶编码: m.jd, MES编码: m.mes, 物料名称: m.name, 单位: m.unit, blocks });
  }
  return out;
});

const payload = {
  meta: {
    出具时间: new Date().toISOString().replace("T", " ").slice(0, 19),
    服务器: "36.140.66.163:8090",
    登录工厂: "YJ（正式库 HSDZ_MES）",
    数据口径: "2026-12-05 当日实时查询；库存数量真源=金蝶同步（kucun），账面流水见库存台账",
    数据来源: "MES 面板查询接口 POST /api/px/queryFormDataList",
  },
  materials: data,
};
await fs.writeFile("D:/YINJIA-main/tools/archive/_purchase-in-flow-check-20261205/data-20261205.json", JSON.stringify(payload, null, 2), "utf8");
console.log("written rows per material:", data.map((m) => m.行号 + ":" + Object.entries(m.blocks).map(([k, v]) => k + "=" + v.total).join(",")).join(" | "));
