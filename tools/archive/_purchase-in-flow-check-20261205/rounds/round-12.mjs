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
  const get = async (url, token) => (await fetch(url, { headers: { Authorization: "Bearer " + token } })).json();
  const line = (r) => [r["领料单号"], r["工单号"], r["领料类型"], r["状态"], r["创建人"], r["创建时间"]].join(" | ");
  const p = await login("YJ");
  const t = await login("YJ_TEST");
  const res = {};
  for (const [ledger, token] of [["正式", p], ["测试", t]]) {
    const j = await get("/api/px/mobilePick/list?keyword=", token);
    const d = (j && j.data) || {};
    const all = [...(d.open || []), ...(d.done || [])];
    const dec = all.filter((x) => /2026-12|2026-12-0/.test(String(x["领料单号"] || "") + String(x["创建时间"] || "")));
    res[ledger] = {
      未完成: d.openTotal, 已完成: d.doneTotal,
      清单中12月: dec.map(line),
      清单中SCLL: all.filter((x) => /^SCLL/.test(String(x["领料单号"] || ""))).map(line).slice(0, 10),
    };
  }
  return res;
});
console.log(JSON.stringify(out, null, 2));
