const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = await task.newPage();
await page.goto("http://127.0.0.1:8090/#/panelx/list/RD_SPEC_DOC?docNo=SD-2026-10-0009", { timeout: 30000 });
await page.waitForTimeout(3500);
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  login: !!document.querySelector('input[placeholder*="账号"]'),
  body: document.body.innerText.slice(0, 250)
}));
console.log(JSON.stringify(info, null, 2));
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-name-spec-carry-20261210/round-11-8090.png' }));
