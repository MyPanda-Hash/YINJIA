const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page('p2');
await page.click('text="YINJIA-MES·测试库"');
await page.waitForTimeout(800);
console.log(await page.snapshot());
