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
  const desc = async (panelCode, code, n) => {
    const j = await get(`/api/px/getFormDescriptor?panelCode=${panelCode}&code=${encodeURIComponent(code)}`, p);
    const s = JSON.stringify(j);
    return s.length > n ? s.slice(0, n) + "…" : s;
  };
  return {
    PI_酒精: await desc("PURCHASE_IN", "PI-2026-11-0176", 1600),
    PI_HEDP: await desc("PURCHASE_IN", "PI-2026-12-0053", 1600),
  };
});
console.log(JSON.stringify(out, null, 2));
