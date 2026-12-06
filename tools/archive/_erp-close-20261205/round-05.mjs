/**
 * 第 5 轮:进「采购订单」面板 → 搜 YJ-20261120-01。
 */
const task = await taskSpace("生单带入金蝶行关闭状态-截图");
const page = task.page("p1");

await page.goto("http://127.0.0.1:5175/#/panelx/list/PU_ORDER", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForLoadState("networkidle").catch(() => {});
await page.waitForTimeout(1200);

const snap = await page.snapshot();
// 只打印与搜索/工具栏相关的片段,避免整棵树刷屏
const lines = snap.split("\n").filter((l) => /textbox|button|combobox|table|行|搜索|查询|分批/.test(l));
console.log(lines.slice(0, 60).join("\n"));
