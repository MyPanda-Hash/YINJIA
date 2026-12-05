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
  const slim = (r) => ({
    领料单号: r["领料单号"] || r.领料单号 || r.outNo, 工单号: r["工单号"], 行: r["工单行号"], 产品: r["产品名称"],
    类型: r["领料类型"], 状态: r["状态"], 项数: r["物料项数"], 已领: r["已领项数"],
    创建人: r["创建人"], 创建时间: r["创建时间"], 提交人: r["提交人"], 提交时间: r["提交时间"],
  });
  const p = await login("YJ");
  const t = await login("YJ_TEST");
  const res = {};
  for (const [ledger, token] of [["正式", p], ["测试", t]]) {
    const all = await get("/api/px/mobilePick/list?keyword=", token);
    const d = (all && all.data) || {};
    const open = (d.open || []).map(slim);
    const done = (d.done || []).map(slim);
    const dec = [...open, ...done].filter((x) => /2026-12/.test(String(x.领料单号 || "") + String(x.创建时间 || "")));
    const sccl12 = [...open, ...done].filter((x) => /SCLL-202612/.test(String(x.领料单号 || "")));
    res[ledger] = {
      未完成数: d.openTotal, 已完成数: d.doneTotal,
      未完成前5: open.slice(0, 5),
      已完成前5: done.slice(0, 5),
      Dec命中: dec.slice(0, 15),
      SCLL12月命中: sccl12.slice(0, 15),
    };
  }
  return res;
});
console.log(JSON.stringify(out, null, 2));
