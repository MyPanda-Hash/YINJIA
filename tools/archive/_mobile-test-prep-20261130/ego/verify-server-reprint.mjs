const BASE = "http://36.140.66.163:8090";
const post = async (p, body, token) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const get = async (p, token) => ({ s: (await (await fetch(BASE + p, { headers: { Authorization: "Bearer " + token } })).json()).code });
const lr = await post("/api/auth/login", { userName: "admin", password: "123456", factory: "YJ_TEST" });
const token = lr.j.data.token;
// UI 刚改成「熔铸车间」⇒ 纸面载荷应跟着变
const rep = await post("/api/px/mobilePick/reprint", { id: 31 }, token);
const pay = rep.j?.data?.["打印"] || rep.j?.data?.["纸面"] || rep.j?.data;
console.log("reprint 领料部门 =", JSON.stringify(pay?.["领料部门"]), " 标题 =", pay?.["标题"]);
// 改回 1#车间(D05,id=5)
const back = await post("/api/px/mobilePick/dept", { id: 31, 部门id: 5 }, token);
console.log("改回 1#车间:", back.s, JSON.stringify(back.j?.data));
const rep2 = await post("/api/px/mobilePick/reprint", { id: 31 }, token);
const pay2 = rep2.j?.data?.["打印"] || rep2.j?.data?.["纸面"] || rep2.j?.data;
console.log("reprint 再取 =", JSON.stringify(pay2?.["领料部门"]));
