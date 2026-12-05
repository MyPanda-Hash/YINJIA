/**
 * 截图取证 2026-12-05(第 1 轮):登录 → 打开「采购订单」→ 找 YJ-20261120-01 → 打开「分批送料」。
 * 目标:看到关闭行显示「金蝶已关闭」、可送上限 0、不可勾选。
 */
const task = await taskSpace("生单带入金蝶行关闭状态-截图");
const page = task.page("p1");

await page.goto("http://127.0.0.1:5175/", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForLoadState("networkidle").catch(() => {});
await page.setWindowBounds?.("normal").catch?.(() => {});

console.log("URL:", await page.url());
console.log(await page.snapshot());
