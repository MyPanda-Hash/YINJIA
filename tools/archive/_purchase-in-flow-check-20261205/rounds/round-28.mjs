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
  const pid = await q(p, "PURCHASE_IN_DETAIL", "酒精");
  const recv = await q(p, "QC_RECV", "Y-P-E");
  const ledger = await q(p, "STOCK_LEDGER", "Y-P-E");
  const keys = (rows) => (rows[0] ? Object.keys(rows[0]) : []);
  const scal = (rows) => {
    const o = {};
    for (const k of keys(rows)) {
      const v = rows[0][k];
      if (v !== null && v !== undefined && typeof v !== "object") o[k] = v;
    }
    return o;
  };
  return {
    INV_keys: keys(inv), INV_row: scal(inv),
    PI_DETAIL_keys: keys(pid), PI_DETAIL_row: scal(pid),
    QC_RECV_keys: keys(recv), QC_RECV_id: recv[0] && recv[0].id,
    LEDGER_keys: keys(ledger),
  };
});
console.log(JSON.stringify(out, null, 2));
