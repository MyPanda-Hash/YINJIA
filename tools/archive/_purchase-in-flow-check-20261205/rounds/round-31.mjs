const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/dashboard", { timeout: 40000 });
await page.waitForTimeout(3000);

const out = await page.evaluate(async () => {
  const login = async (factory) => {
    const r = await fetch("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userName: "admin", password: "123456", factory }),
    });
    const j = await r.json();
    return j.data && j.data.token;
  };
  const q = async (token, panelCode, keyword) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize: 3 }),
    });
    const j = await r.json();
    const d = (j && j.data) || {};
    return (d.list || []);
  };
  const scal = (row) => {
    const o = {};
    for (const k of Object.keys(row || {})) {
      const v = row[k];
      if (v !== null && v !== undefined && typeof v !== "object") o[k] = v;
    }
    return o;
  };
  const p = await login("YJ");
  const insp = await q(p, "QC_INSP", "IJ-2026-12-0007");
  const pi = await q(p, "PURCHASE_IN", "PI-2026-11-0176");
  const mo = await q(p, "MATERIAL_OUT", "SCLL-20261003-00002");
  const recv = await q(p, "QC_RECV", "SL-2026-11-0169");
  return {
    QC_INSP: scal(insp[0]),
    PURCHASE_IN: scal(pi[0]),
    MATERIAL_OUT: scal(mo[0]),
    QC_RECV_keys: recv[0] ? Object.keys(recv[0]) : [],
  };
});
console.log(JSON.stringify(out, null, 2));
