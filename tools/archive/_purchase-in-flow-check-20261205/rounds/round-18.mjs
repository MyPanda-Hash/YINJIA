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
  const fmt = (o, keys) => keys.map((k) => (o[k] === undefined || o[k] === null ? "" : String(o[k]))).join(" | ");
  const p = await login("YJ");
  const recv = await raw(p, "QC_RECV", "HEDP", 2);
  const insp = await raw(p, "QC_INSP", "硅胶", 6);
  const poSilica = await raw(p, "PU_ORDER_DETAIL", "硅胶", 6);
  const inSilica = await raw(p, "PURCHASE_IN_DETAIL", "硅胶", 6);
  const poTri = await raw(p, "PU_ORDER_DETAIL", "三羧酸", 6);
  const inTri = await raw(p, "PURCHASE_IN_DETAIL", "三羧酸", 6);
  const recvTri = await raw(p, "QC_RECV", "三羧酸", 6);
  const inspTri = await raw(p, "QC_INSP", "三羧酸", 6);
  return {
    暂收单原始行: recv.list[0],
    来料检验_硅胶: insp.total,
    PO_硅胶: poSilica.list.map((o) => fmt(o, ["单据编号", "单据日期", "物料编码", "物料名称", "数量", "单据状态"])),
    入库_硅胶: inSilica.list.map((o) => fmt(o, ["单据编号", "单据日期", "存货", "实收数量", "审核人"])),
    PO_三羧酸: poTri.list.map((o) => fmt(o, ["单据编号", "单据日期", "物料编码", "物料名称", "数量", "单据状态"])),
    入库_三羧酸: inTri.list.map((o) => fmt(o, ["单据编号", "单据日期", "存货", "实收数量", "审核人"])),
    暂收_三羧酸: recvTri.total,
    检验_三羧酸: inspTri.total,
  };
});
console.log(JSON.stringify(out, null, 2));
