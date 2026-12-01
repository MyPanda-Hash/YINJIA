const BASE = "http://36.140.66.163:8090";
const post = async (p, body, token) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const lr = await post("/api/auth/login", { userName: "admin", password: "123456", factory: "YJ_TEST" });
const token = lr.j.data.token;
for (const kind of ["组装", "混料"]) {
  const gen = await post("/api/px/mobilePick/create/batch", { items: [{ woNo: "GD-2026-11-0036", line: 1, kind }], 打印: true }, token);
  const ok = (gen.j?.data?.["成功"] || [])[0];
  const fail = (gen.j?.data?.["失败"] || [])[0];
  if (fail) { console.log(`[${kind}] 失败:`, JSON.stringify(fail).slice(0, 300)); continue; }
  const print = ok["打印"] || {};
  console.log(`[${kind}] 单号=${ok["领料单号"]} 台账id=${ok.id} 状态=${ok["状态"]} 物料项数=${ok["物料项数"]}`);
  console.log(`        标题=${print["标题"]} 领料部门=${JSON.stringify(print["领料部门"])}`);
  (print["明细"] || []).forEach((r, i) => console.log(`        行${i + 1}: ${r["材料名称"]} | ${r["规格"] || "-"} | ${r["单位"]} | 请领 ${r["请领数量"]}`));
}
