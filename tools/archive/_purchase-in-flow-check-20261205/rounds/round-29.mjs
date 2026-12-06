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
  const p = await login("YJ");
  const inv = await q(p, "INV", "Y-P-E");
  const o = {};
  if (inv[0]) for (const k of Object.keys(inv[0])) {
    const v = inv[0][k];
    if (v !== null && v !== undefined && typeof v !== "object") o[k] = v;
  }
  return { INV_scalars: o, INV_allKeys: inv[0] ? Object.keys(inv[0]) : [] };
});
console.log(JSON.stringify(out, null, 2));
