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
  const q = async (token, panelCode, keyword, pageSize = 5) => {
    const r = await fetch("/api/px/queryFormDataList", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ panelCode, condition: {}, keyword, pageNo: 1, pageSize }),
    });
    const j = await r.json();
    const d = j.data || j;
    const list = (d && d.list) || [];
    return {
      code: j.code, msg: j.msg, total: d && d.totalSize,
      rows: list.slice(0, pageSize).map((x) => {
        const keys = ["单据编号", "单据日期", "物料编码", "物料名称", "生产车间", "领用人", "单据状态", "创建时间", "批号", "仓库"];
        const o = {};
        for (const k of keys) if (x[k] !== undefined && x[k] !== null && x[k] !== "") o[k] = x[k];
        return o;
      }),
    };
  };
  const p = await login("YJ");
  const t = await login("YJ_TEST");
  return {
    正式_领料单最新: await q(p, "MATERIAL_OUT", ""),
    正式_领料单12月: await q(p, "MATERIAL_OUT", "2026-12"),
    正式_领料明细: await q(p, "PROD_PICK_LIST", ""),
    正式_领料明细SCLL12月: await q(p, "PROD_PICK_LIST", "SCLL-202612"),
    测试_领料单最新: await q(t, "MATERIAL_OUT", ""),
    测试_领料单12月: await q(t, "MATERIAL_OUT", "2026-12"),
    测试_领料明细最新: await q(t, "PROD_PICK_LIST", ""),
    测试_领料明细SCLL12月: await q(t, "PROD_PICK_LIST", "SCLL-202612"),
  };
});
console.log(JSON.stringify(out, null, 2));
