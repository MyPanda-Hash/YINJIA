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
  const p = await login("YJ");
  const log = await get("/api/sys/usageLog?panelName=%E9%80%81%E6%96%99%E6%9A%82%E6%94%B6%E5%8D%95&start=2026-11-15&end=2026-12-06&page=1&size=600", p);
  const rows = ((log && log.data && log.data.rows) || []).filter((x) => /SL-2026-11-0169|SL-2026-12-0044|SL-2026-11-0086/.test(x.docNo || ""));
  const desc = async (panelCode, code) => {
    const j = await get(`/api/px/getFormDescriptor?panelCode=${panelCode}&code=${encodeURIComponent(code)}`, p);
    const d = (j && j.data) || {};
    const o = {};
    for (const k of Object.keys(d)) {
      if (["detail", "detailData", "items", "config", "fields"].includes(k)) continue;
      const v = d[k];
      if (v !== null && v !== "" && typeof v !== "object") o[k] = v;
    }
    return o;
  };
  return {
    暂收单动作: rows.map((x) => [x.createdAt, x.actionName, x.docNo, x.realName].join(" | ")),
    酒精暂收SL169: await desc("QC_RECV", "SL-2026-11-0169"),
    HEDP暂收SL0044: await desc("QC_RECV", "SL-2026-12-0044"),
  };
});
console.log(JSON.stringify(out, null, 2));
