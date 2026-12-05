const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");

const out = await page.evaluate(async () => {
  const g = async (url, token) => {
    const r = await fetch(url, { headers: token ? { Authorization: "Bearer " + token } : {} });
    const t = await r.text();
    try { return JSON.parse(t); } catch { return t.slice(0, 300); }
  };
  const lr = await fetch("/api/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userName: "admin", password: "123456", factory: "YJ" }),
  });
  const lj = await lr.json();
  const token = lj.data && lj.data.token;
  return {
    factories: await g("/api/base/factory/list"),
    build: await g("/api/build", token),
  };
});
console.log(JSON.stringify(out, null, 2));
