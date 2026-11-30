// 只读验证:服务器 8090 上「基础数据 > 部门」列表是否已只剩金蝶真实账套的 26 个部门
const task = await taskSpace("verify server dept list aligned to kingdee");
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/", { timeout: 45000 });
await page.waitForTimeout(1500);
console.log(await page.snapshot());
