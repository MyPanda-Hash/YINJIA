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
  const raw = async (token, panelCode, keyword, pageSize = 1) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return (d.list || [])[0] || null;
  };
  const p = await login("YJ");
  const piAlc = await raw(p, "PURCHASE_IN", "PI-2026-11-0176");
  const piHedp = await raw(p, "PURCHASE_IN", "PI-2026-12-0053");
  const recv = await raw(p, "QC_RECV", "SL-2026-11-0169");
  const pick = (o) => {
    const r = {};
    for (const k of Object.keys(o || {})) {
      const v = o[k];
      if (v === null || v === "" || Array.isArray(v) || typeof v === "object") continue;
      r[k] = v;
    }
    return r;
  };
  return { 酒精入库单: pick(piAlc), HEDP入库单: pick(piHedp), 酒精暂收单: pick(recv) };
});
console.log(JSON.stringify(out, null, 2));
