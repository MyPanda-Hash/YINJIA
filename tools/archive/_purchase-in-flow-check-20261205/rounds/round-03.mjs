const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");

const out = await page.evaluate(async () => {
  const login = async (factory) => {
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userName: "admin", password: "123456", factory }),
    });
    const j = await r.json();
    return { status: r.status, code: j.code, msg: j.msg, token: j.data && j.data.token, factory: j.data && j.data.user && j.data.user.factory };
  };
  const query = async (token, keyword) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode: "MATERIAL_OUT", condition: {}, keyword, pageNo: 1, pageSize: 10 }),
    });
    const j = await r.json();
    const d = j.data || j;
    const list = (d && d.list) || [];
    return {
      status: r.status, code: j.code, msg: j.msg, total: d && d.totalSize,
      rows: list.slice(0, 6).map((x) => [x["单据编号"], x["单据日期"], x["生产车间"], x["领用人"], x["单据状态"], x["是否已转ERP"], x["创建人"], x["创建时间"]]),
    };
  };
  const prod = await login("YJ");
  const test = await login("YJ_TEST");
  return {
    正式库登录: { status: prod.status, code: prod.code, msg: prod.msg, factory: prod.factory },
    测试库登录: { status: test.status, code: test.code, msg: test.msg, factory: test.factory },
    正式_精确: prod.token ? await query(prod.token, "SCLL-20261204-00015") : null,
    正式_当天: prod.token ? await query(prod.token, "SCLL-20261204") : null,
    正式_当月: prod.token ? await query(prod.token, "SCLL-202612") : null,
    测试_精确: test.token ? await query(test.token, "SCLL-20261204-00015") : null,
  };
});
console.log(JSON.stringify(out, null, 2));
