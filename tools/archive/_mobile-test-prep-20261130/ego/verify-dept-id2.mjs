const BASE = "http://127.0.0.1:8092";
const post = async (path, body, token) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const get = async (path, token) => {
  const r = await fetch(BASE + path, { headers: { Authorization: "Bearer " + token } });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const lr = await post("/api/auth/login", { userName: "admin", password: "123456", factory: "YJ_TEST" });
const token = lr.j.data.token;
const depts = await get("/api/px/mobilePick/depts", token);
const pick = (depts.j.data || []).filter(d => ["BM00016","BM00019"].includes(d.编码));
console.log("候选:", pick.map(d => d.编码 + "/" + d.名称 + " id=" + d.id).join("  "));
const t = pick.find(d => d.编码 === "BM00019");
const r1 = await post("/api/px/mobilePick/dept", { id: 864, 部门id: t.id }, token);
console.log("按部门id改→博辰仓:", r1.s, JSON.stringify(r1.j.data));
const rep = await post("/api/px/mobilePick/reprint", { id: 864 }, token);
const pay = rep.j?.data?.打印 || rep.j?.data?.纸面 || rep.j?.data;
console.log("补打印载荷.领料部门:", JSON.stringify(pay?.领料部门));
const back = pick.find(d => d.编码 === "BM00016");
const r2 = await post("/api/px/mobilePick/dept", { id: 864, 部门id: back.id }, token);
console.log("改回1号车间:", r2.s, JSON.stringify(r2.j.data));
const r3 = await post("/api/px/mobilePick/dept", { id: 864, 部门id: 999999 }, token);
console.log("不存在的部门id:", r3.s, r3.j?.message);
