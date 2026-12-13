const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
await page.click('text="新增"');
await page.waitForTimeout(2500);
console.log(await page.snapshot());
