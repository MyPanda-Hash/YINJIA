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
  const q = async (token, panelCode, keyword, pageSize = 6, pick) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return {
      code: j.code, msg: j.msg, total: d.totalSize,
      rows: (d.list || []).slice(0, pageSize).map((x) => pick.map((k) => x[k] ?? "").join(" | ")),
    };
  };
  const p = await login("YJ");
  const PU = ["单据编号", "单据日期", "物料编码", "物料名称", "数量", "供应商", "单据状态"];
  const RECV = ["单据编号", "单据日期", "供应商", "单据状态"];
  const INSP = ["单据编号", "单据日期", "单据状态", "审核人"];
  const inPo = await q(p, "PU_ORDER_DETAIL", "HEDP", 6, PU);
  const inRecv = await q(p, "QC_RECV", "HEDP", 6, RECV);
  const inInsp = await q(p, "QC_INSP", "HEDP", 6, INSP);
  const inRecvAlc = await q(p, "QC_RECV", "酒精", 6, RECV);
  const inInspAlc = await q(p, "QC_INSP", "酒精", 6, INSP);
  const poAlc = await q(p, "PU_ORDER_DETAIL", "酒精", 6, PU);
  return { 采购订单_HEDP: inPo, 送料暂收_HEDP: inRecv, 来料检验_HEDP: inInsp, 采购订单_酒精: poAlc, 送料暂收_酒精: inRecvAlc, 来料检验_酒精: inInspAlc };
});
console.log(JSON.stringify(out, null, 2));
