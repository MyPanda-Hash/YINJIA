// 第 1 轮:打开本机 vite(5173),看采购入库单面板现状(左栏排序/分页条位置)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
await page.goto('http://localhost:5173/', { timeout: 60000 });
await page.waitForTimeout(3000);
console.log({ url: await page.url(), title: await page.title() });
console.log(await page.snapshot());
