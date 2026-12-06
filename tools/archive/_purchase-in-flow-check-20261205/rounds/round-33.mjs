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
  const q = async (token, panelCode, keyword) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize: 500 }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return d.list || [];
  };
  const s = (v) => (v === undefined || v === null || typeof v === "object" ? "" : v);
  const itemsQty = (row) => {
    const it = row.detail && row.detail.items;
    if (!Array.isArray(it) || !it.length) return "";
    return it.map((x) => [s(x["物料编码"]), s(x["数量"]), s(x["计量单位"])].filter(Boolean).join(" ")).join("; ");
  };
  const p = await login("YJ");

  const MERGE = [
    { no: "①", jd: "P-E", mes: "Y-P-E", name: "95%酒精", kws: ["Y-P-E", "P-E"] },
    { no: "③", jd: "Y-P-A", mes: "Y-P-A", name: "2-膦酸基-1,2，4-三羟酸丁烷（PBTCA）", kws: ["Y-P-A"] },
    { no: "⑤", jd: "Y-GL-300400", mes: "Y-GL-300400", name: "硅胶粉300-400目", kws: ["Y-GL-300400"] },
  ];
  const TYPE_ORDER = { 采购订单: 1, 送料暂收单: 2, 来料检验单: 3, 采购入库单: 4, 生产领料单: 5 };
  const out = [];

  for (const m of MERGE) {
    const rows = [];
    const seen = new Set();
    const push = (r) => {
      const k = [r.单据类型, r.单据编号, r.单据日期, r.数量, r.采购订单号].join("|");
      if (seen.has(k)) return;
      seen.add(k);
      rows.push(r);
    };

    // 1) 采购订单行
    for (const kw of m.kws) {
      for (const x of await q(p, "PU_ORDER_DETAIL", kw)) {
        push({
          行号: m.no, 物料编码: m.mes, 物料名称: m.name, 单据类型: "采购订单",
          单据编号: s(x["单据编号"]), 单据日期: s(x["单据日期"]),
          采购订单号: s(x["单据编号"]), 上游单号: "", 数量: s(x["数量"]) + " " + s(x["单位"]),
          供应商: s(x["供应商"]), 单据状态: s(x["单据状态"]), 审核人: "",
        });
      }
    }

    // 2) 送料暂收单（头带采购订单号）
    for (const kw of m.kws) {
      for (const x of await q(p, "QC_RECV", kw)) {
        push({
          行号: m.no, 物料编码: m.mes, 物料名称: m.name, 单据类型: "送料暂收单",
          单据编号: s(x["单号"]), 单据日期: s(x["单据日期"]),
          采购订单号: s(x["采购订单号"]), 上游单号: "", 数量: itemsQty(x),
          供应商: s(x["供应商"]), 单据状态: s(x["单据状态"]), 审核人: s(x["审核人"]),
        });
      }
    }

    // 3) 来料检验单（头带暂收单号 + 采购订单号）
    for (const kw of m.kws) {
      for (const x of await q(p, "QC_INSP", kw)) {
        push({
          行号: m.no, 物料编码: m.mes, 物料名称: m.name, 单据类型: "来料检验单",
          单据编号: s(x["单据编号"]), 单据日期: s(x["单据日期"]),
          采购订单号: s(x["采购订单号"]), 上游单号: s(x["暂收单号"]), 数量: s(x["批次号"]),
          供应商: s(x["供应商"]), 单据状态: s(x["单据状态"]), 审核人: s(x["审核人"]),
        });
      }
    }

    // 4) 采购入库单：明细拿单号 → 逐单取头（采购订单号/来源/来源单号）
    const piNos = new Set();
    for (const kw of m.kws) {
      for (const x of await q(p, "PURCHASE_IN_DETAIL", kw)) piNos.add(s(x["单据编号"]));
    }
    for (const no of piNos) {
      if (!no) continue;
      const heads = await q(p, "PURCHASE_IN", no);
      const h = heads.find((x) => s(x["单据编号"]) === no) || heads[0] || {};
      const dets = await q(p, "PURCHASE_IN_DETAIL", no);
      const qty = dets.filter((d) => s(d["单据编号"]) === no)
        .map((d) => s(d["实收数量"]) + " " + s(d["计量单位"])).join("; ");
      const src = s(h["来源"]);
      push({
        行号: m.no, 物料编码: m.mes, 物料名称: m.name, 单据类型: "采购入库单",
        单据编号: no, 单据日期: s(h["单据日期"]),
        采购订单号: s(h["采购订单号"]),
        上游单号: src ? (src + " " + s(h["来源单号"])) : "历史导入（无 MES 来源）",
        数量: qty, 供应商: s(h["供应商"]), 单据状态: s(h["单据状态"]), 审核人: s(h["审核人"]),
      });
    }

    // 5) 生产领料单（不挂采购订单，按物料消耗）
    for (const kw of m.kws) {
      for (const x of await q(p, "MATERIAL_OUT_DETAIL", kw)) {
        push({
          行号: m.no, 物料编码: s(x["材料编码"]) || m.jd, 物料名称: s(x["材料名称"]) || m.name,
          单据类型: "生产领料单", 单据编号: s(x["单据编号"]), 单据日期: s(x["单据日期"]),
          采购订单号: "", 上游单号: "生产消耗（" + s(x["生产车间"]) + "）", 数量: s(x["数量"]) + " " + s(x["计量单位"]),
          供应商: "", 单据状态: "已审核", 审核人: s(x["审核人"]),
        });
      }
    }

    rows.sort((a, b) => {
      if (a.采购订单号 !== b.采购订单号) return String(b.采购订单号).localeCompare(String(a.采购订单号));
      const ta = TYPE_ORDER[a.单据类型] || 9, tb = TYPE_ORDER[b.单据类型] || 9;
      if (ta !== tb) return ta - tb;
      return String(a.单据日期).localeCompare(String(b.单据日期));
    });
    out.push({ no: m.no, jd: m.jd, mes: m.mes, name: m.name, rows });
  }
  return out;
});

const payload = {
  meta: {
    出具时间: new Date().toISOString().replace("T", " ").slice(0, 19),
    服务器: "36.140.66.163:8090",
    登录工厂: "YJ（正式库 HSDZ_MES）",
    口径: "每行一张单据；「对应采购订单号」取自 送料暂收单/来料检验单/采购入库单 表头的「采购订单号」；生产领料不挂采购订单",
  },
  materials: data,
};
await fs.writeFile("D:/YINJIA-main/tools/archive/_purchase-in-flow-check-20261205/data-orders-20261205.json", JSON.stringify(payload, null, 2), "utf8");
console.log(data.map((m) => m.no + " 行=" + m.rows.length).join(" | "));
