/**
 * 第 4 轮:填账号密码 + 点「进入系统」→ 等进工作台。
 */
const task = await taskSpace("生单带入金蝶行关闭状态-截图");
const page = task.page("p1");

await page.fill("@4", "admin");
await page.fill("@6", "123456");
await page.click("@9", { label: "点击进入系统" });
await page.waitForFunction(() => !location.hash.includes("login"), undefined, { timeout: 60000 }).catch(() => {});
await page.waitForLoadState("networkidle").catch(() => {});

console.log("URL:", await page.url());
const snap = await page.snapshot();
console.log(snap.slice(0, 1800));
