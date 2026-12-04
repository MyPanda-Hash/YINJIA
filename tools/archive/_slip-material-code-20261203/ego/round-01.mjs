// round-01:浏览器打印层(真实 pickSlipHtml)八列渲染 —— 订单号 后面紧跟 物料编码
// 载荷是合成数据(与用户截图那 8 行同形),不碰接口:这一轮只验"纸上印出来是什么样"。
const task = await taskSpace("slip-material-code-20261203");
const page = task.page("p1");
const restore = async () => {
  try {
    const w = await page.cdp("Browser.getWindowForTarget", {});
    if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
    await page.waitForTimeout(400);
  } catch (e) {}
};

await page.goto("http://localhost:5173/", { timeout: 40000 });
await page.waitForTimeout(3000);
await restore();

const out = await page.evaluate(`(async () => {
  const { pickSlipHtml } = await import('/src/business/print-formats.js');
  const rows = [
    { 物料编码: 'YJ-XBL-001', 材料名称: '中效阻燃烧结炭棒/滤芯', 规格: '63*40*242.5', 单位: '支', 请领数量: 0, 实发数量: 250, 备注: 'PC0000' },
    { 物料编码: 'YJ-BSB-130', 材料名称: '黑色无纺布130g', 规格: '220*238mm(10寸)', 单位: '张', 请领数量: 0, 实发数量: 250, 备注: 'PC0000' },
    { 物料编码: 'C-89-04**TB', 材料名称: '5寸透明网', 规格: '255mm', 单位: 'PCS', 请领数量: 0, 实发数量: 250, 备注: 'PC0000' },
    { 物料编码: 'YJ-M-0007', 材料名称: '密封圈', 规格: '灰色中性(细棉)', 单位: 'PCS', 请领数量: 0, 实发数量: 500, 备注: 'PC0000' },
    { 物料编码: 'YJ-BZ-0011', 材料名称: '包装盒', 规格: '10寸(TPR)', 单位: 'PCS', 请领数量: 0, 实发数量: 500, 备注: 'PC0000' },
    { 物料编码: 'YJ-LX-0021', 材料名称: '滤纸', 规格: '37.5*37.5*29', 单位: '个', 请领数量: 0, 实发数量: 10, 备注: 'PC0000' },
    { 物料编码: 'YJ-JD-0002', 材料名称: '胶垫', 规格: '配37*37*28.5使用', 单位: '个', 请领数量: 0, 实发数量: 80, 备注: 'PC0000' },
    { 物料编码: 'YJ-BX-0003', 材料名称: '包装箱', 规格: '', 单位: '张', 请领数量: 0, 实发数量: 250, 备注: 'PC0000' },
  ];
  const payload = {
    标题: '生产领料单（组装）', 工单号: 'GD-2026-11-0038', 工单行号: 1,
    领料单号: 'LL-2026-11-0022', 领料部门: '仓管部', 打印日期: '2026-12-03', 明细: rows,
  };
  const html = pickSlipHtml(payload, '');
  document.open();
  document.write('<!doctype html><html><head><meta charset="utf-8"><style>body{background:#f5f5f5;margin:0;padding:12px}</style></head><body>' + html + '</body></html>');
  document.close();
  const ths = [...document.querySelectorAll('th')].map((t) => t.textContent.trim());
  const firstRow = [...document.querySelectorAll('tbody tr')][0];
  return {
    heads: ths,
    headCount: ths.length,
    colsInFirstRow: firstRow ? firstRow.children.length : 0,
    firstRowCells: firstRow ? [...firstRow.children].map((td) => td.textContent.trim()) : [],
    codesOnPaper: rows.map((r) => r.物料编码).filter((c) => document.body.innerText.includes(c)),
  };
})()`);
console.log('SLIP_PROBE ' + JSON.stringify(out, null, 2));
await page.waitForTimeout(1200);
await restore();
await page.screenshot({ path: "D:/YINJIA-main/tools/archive/_slip-material-code-20261203/shot-01-browser-layer.png", fullPage: true });
console.log('DONE');
