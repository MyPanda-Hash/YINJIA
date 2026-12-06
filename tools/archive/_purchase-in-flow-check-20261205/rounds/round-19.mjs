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
  const raw = async (token, panelCode, keyword, pageSize = 6) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return { total: d.totalSize, list: (d.list || []).slice(0, pageSize) };
  };
  const line = (o, keys) => keys.map((k) => (o[k] === undefined || o[k] === null ? "" : String(o[k]))).join(" | ");
  const p = await login("YJ");
  const recvAlc = await raw(p, "QC_RECV", "酒精", 6);
  const recvSilica = await raw(p, "QC_RECV", "硅胶", 6);
  const poPhos = await raw(p, "PU_ORDER_DETAIL", "磷酸", 6);
  const poPBT = await raw(p, "PU_ORDER_DETAIL", "Y-P-A", 6);
  const inspAll = await raw(p, "QC_INSP", "IJ-2026-12", 12);
  const pi12 = await raw(p, "PURCHASE_IN", "PI-2026-12", 12);
  return {
    酒精暂收: recvAlc.list.map((o) => line(o, ["单号", "单据日期", "供应商", "单据状态", "采购订单号"])),
    硅胶暂收: recvSilica.list.map((o) => line(o, ["单号", "单据日期", "供应商", "单据状态"])),
    PO_磷酸: poPhos.list.map((o) => line(o, ["单据编号", "单据日期", "物料编码", "物料名称", "数量"])),
    PO_YPA: poPBT.list.map((o) => line(o, ["单据编号", "单据日期", "物料编码", "物料名称", "数量"])),
    来料检验12月: inspAll.list.map((o) => line(o, ["单据编号", "单据日期", "单据状态", "审核人", "供应商"])),
    采购入库12月: pi12.list.map((o) => line(o, ["单据编号", "单据日期", "单据状态", "审核人", "供应商"])),
  };
});
console.log(JSON.stringify(out, null, 2));
