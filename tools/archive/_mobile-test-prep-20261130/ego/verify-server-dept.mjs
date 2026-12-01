const BASE = "http://36.140.66.163:8090";
const post = async (p, body, token) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const get = async (p, token) => {
  const r = await fetch(BASE + p, { headers: token ? { Authorization: "Bearer " + token } : {} });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const build = await get("/api/build");
console.log("build:", JSON.stringify(build.j?.data));

for (const factory of ["YJ_TEST", "YJ"]) {
  const lr = await post("/api/auth/login", { userName: "admin", password: "123456", factory });
  const token = lr.j?.data?.token;
  const depts = await get("/api/px/mobilePick/depts", token);
  console.log(`\n[${factory}] 登录 ${lr.s}; 部门下拉 ${depts.s} 条数=${depts.j?.data?.length}`);
  if (factory === "YJ_TEST") {
    const gen = await post("/api/px/mobilePick/create/batch", { items: [{ woNo: "GD-2026-11-0036", line: 1, kind: "组装" }], 打印: true }, token);
    const ok = (gen.j?.data?.["成功"] || [])[0];
    const fail = (gen.j?.data?.["失败"] || [])[0];
    if (fail) console.log("  生成失败:", JSON.stringify(fail).slice(0, 300));
    if (ok) {
      console.log("  生成:", gen.s, "单号=", ok["领料单号"], "台账id=", ok.id, "重复=", ok["重复"]);
      console.log("  打印载荷.领料部门 =", JSON.stringify(ok["打印"]?.["领料部门"]), " 明细行数=", ok["打印"]?.["明细"]?.length);
      const doc = await get("/api/px/mobilePick/doc?id=" + ok.id, token);
      console.log("  /doc 部门 =", doc.j?.data?.["领料部门"], "/", doc.j?.data?.["领料部门名称"]);
    }
  }
}
