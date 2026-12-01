const BASE = "http://36.140.66.163:8090";
const post = async (p, body, token) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const lr = await post("/api/auth/login", { userName: "jxg", password: "123456", factory: "YJ_TEST" });
const token = lr.j?.data?.token;
const r = await post("/api/px/slip/rows", { 面板: "MATERIAL_RET", 单据编号: "TL-2026-12-0001" }, token);
const d = r.j?.data || {};
console.log(`  部门=${JSON.stringify(d["部门"])} 工单号=${JSON.stringify(d["工单号"])} 工单行号=${JSON.stringify(d["工单行号"])} 行数=${(d["明细"]||[]).length}`);
