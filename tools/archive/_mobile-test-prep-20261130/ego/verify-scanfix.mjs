const BASE = "http://36.140.66.163:8090";
const post = async (p, body, token) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const lr = await post("/api/auth/login", { userName: "jxg", password: "123456", factory: "YJ_TEST" });
const token = lr.j.data.token;

// 组装单
const g1 = await post("/api/px/mobilePick/create/batch", { items: [{ woNo: "GD-2026-11-0036", line: 1, kind: "组装" }], 打印: false }, token);
const a = (g1.j?.data?.["成功"] || [])[0]; const asmId = a?.id;
// 混料单
const g2 = await post("/api/px/mobilePick/create/batch", { items: [{ woNo: "GD-2026-11-0036", line: 1, kind: "混料" }], 打印: false }, token);
const m = (g2.j?.data?.["成功"] || [])[0]; const mixId = m?.id;
console.log("组装台账", asmId, a?.["领料单号"], "| 混料台账", mixId, m?.["领料单号"]);

async function scan(id, body, label) {
  const r = await post("/api/px/mobilePick/scanMaterial", { id, side: "pick", ...body }, token);
  const d = r.j?.data || {};
  console.log(`\n[${label}] -> ${r.s}`);
  if (r.s === 200) {
    console.log("   编码=" + d["编码"], "名称=" + d["名称"], "可用总量=" + d["可用总量"], "扫到批次=" + JSON.stringify(d["扫到批次"]));
    console.log("   批次明细=" + JSON.stringify((d["批次"] || []).slice(0, 4)));
  } else {
    console.log("   " + (r.j?.message || ""));
  }
}
// ① 二维码原文(老客户端/扫码枪直传):应当自动拆出 编码+批号
await scan(asmId, { code: "0@YJ-XWR-031@20261130@100" }, "组装单 + 二维码原文");
// ② 只给编码
await scan(asmId, { code: "YJ-XWR-031", batch: "20261130" }, "组装单 + 编码");
// ③ 扫错单:组装单扫混料料
await scan(asmId, { code: "0@YJ-XH-002@20261130@100" }, "组装单扫混料料(应提示去混料单)");
// ④ 混料单扫混料料
await scan(mixId, { code: "0@YJ-XH-002@20261130@100" }, "混料单扫混料料");
console.log("\nID_ASM=" + asmId + " ID_MIX=" + mixId);
