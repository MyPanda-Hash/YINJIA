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
  const query = async (token, keyword, pageSize) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode: "MATERIAL_OUT", condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = j.data || j;
    const list = (d && d.list) || [];
    return {
      total: d && d.totalSize,
      rows: list.slice(0, 8).map((x) => [x["单据编号"], x["单据日期"], x["生产车间"], x["领用人"], x["单据状态"], x["创建时间"]]),
    };
  };
  const p = await login("YJ");
  const t = await login("YJ_TEST");
  return {
    正式_空关键字: await query(p, "", 5),
    正式_11月: await query(p, "SCLL-202611", 5),
    正式_12月LL前缀: await query(p, "LL-202612", 5),
    测试_空关键字: await query(t, "", 5),
    测试_11月: await query(t, "SCLL-202611", 5),
  };
});
console.log(JSON.stringify(out, null, 2));
