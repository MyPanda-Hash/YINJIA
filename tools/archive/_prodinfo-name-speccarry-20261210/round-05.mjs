const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
console.log(await page.snapshot());
