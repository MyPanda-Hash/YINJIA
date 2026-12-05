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
  const get = async (url, token) => {
    const r = await fetch(url, { headers: { Authorization: "Bearer " + token } });
    const j = await r.json();
    return j;
  };
  const rows = (j) => {
    const d = (j && j.data) || {};
    const list = d.list || d.rows || [];
    return { total: d.totalSize !== undefined ? d.totalSize : d.total, sample: list.slice(0, 20).map((x) => ({
      t: x.created_at || x.createdAt, real: x.real_name || x.realName, user: x.user_name || x.userName,
      ev: x.event_type, panel: x.panel_name || x.panelName, act: x.action_name || x.actionName, doc: x.doc_no || x.docNo, ip: x.ip,
    })) };
  };
  const p = await login("YJ");
  const t = await login("YJ_TEST");
  const res = {};
  for (const [name, token] of [["正式", p], ["测试", t]]) {
    res[name + "_领料单12月"] = rows(await get("/api/sys/usageLog?panelName=%E7%94%9F%E4%BA%A7%E9%A2%86%E6%96%99%E5%8D%95&start=2026-12-01&end=2026-12-06&page=1&size=50", token));
    res[name + "_SCLL12月"] = rows(await get("/api/sys/usageLog?panelName=%E7%94%9F%E4%BA%A7%E9%A2%86%E6%96%99%E5%8D%95&start=2026-11-20&end=2026-12-06&page=1&size=50", token));
    res[name + "_全部12月4日"] = rows(await get("/api/sys/usageLog?start=2026-12-04&end=2026-12-05&page=1&size=50", token));
  }
  return res;
});
console.log(JSON.stringify(out, null, 2));
