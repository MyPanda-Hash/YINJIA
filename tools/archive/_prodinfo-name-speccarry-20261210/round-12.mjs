const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = (await task.pages()).find((p) => p.label === 'p2') || task.page('p2');
console.log(await page.snapshot());
