const BASE = "http://36.140.66.163:8090";
const post = async (p, body, token) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const lr = await post("/api/auth/login", { userName: "jxg", password: "123456", factory: "YJ_TEST" });
const token = lr.j?.data?.token;
const rows = await post("/api/px/slip/rows", { 面板: "MATERIAL_RET", 单据编号: "TL-2026-12-0001" }, token);
const d = rows.j?.data || {};
// 与前端 buildSlipPayload 完全同口径
const payload = {
  类型: "MAT_RET_SLIP",
  标题: "生产退料单",
  领料单号: "TL-2026-12-0001",
  领料部门: d["部门"],
  打印日期: d["单据日期"],
  工单号: d["工单号"],
  工单行号: d["工单行号"],
  明细: d["明细"] || [],
  来源: "verify",
};
console.log("载荷:", JSON.stringify({ ...payload, 明细: payload.明细.length + " 行" }));
const enq = await post("/api/px/print/enqueue", payload, token);
console.log("enqueue ->", enq.s, JSON.stringify(enq.j?.data || enq.j?.message));
