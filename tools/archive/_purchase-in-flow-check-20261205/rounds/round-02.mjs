const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");

const out = await page.evaluate(async () => {
  const token = localStorage.getItem("mes_token") || "";
  const post = async (url, body) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(body),
    });
    const t = await r.text();
    try { return { status: r.status, json: JSON.parse(t) }; } catch { return { status: r.status, text: t.slice(0, 400) }; }
  };
  const pick = (res) => {
    const d = res.json && (res.json.data || res.json);
    const list = (d && d.list) || [];
    return {
      status: res.status,
      code: res.json && res.json.code,
      msg: res.json && res.json.msg,
      total: d && d.totalSize,
      rows: list.slice(0, 8).map((r) => ({
        单据编号: r["单据编号"], 单据日期: r["单据日期"], 生产车间: r["生产车间"], 领用人: r["领用人"],
        单据状态: r["单据状态"], 是否已转ERP: r["是否已转ERP"], ERP单号: r["ERP单号"], 创建人: r["创建人"], 创建时间: r["创建时间"],
      })),
    };
  };
  const exact = await post("/api/px/queryFormDataList", { panelCode: "MATERIAL_OUT", condition: {}, keyword: "SCLL-20261204-00015", pageNo: 1, pageSize: 10 });
  const day = await post("/api/px/queryFormDataList", { panelCode: "MATERIAL_OUT", condition: {}, keyword: "SCLL-20261204", pageNo: 1, pageSize: 10 });
  const month = await post("/api/px/queryFormDataList", { panelCode: "MATERIAL_OUT", condition: {}, keyword: "SCLL-202612", pageNo: 1, pageSize: 10 });
  return { 当前工厂: (document.body.innerText.match(/YINJIA-MES·[^\s|]*/) || [""])[0], 精确单号: pick(exact), 当天: pick(day), 当月: pick(month) };
});
console.log(JSON.stringify(out, null, 2));
