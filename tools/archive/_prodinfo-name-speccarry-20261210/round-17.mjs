const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page('p2');
await page.goto("http://127.0.0.1:8090/#/panelx/list/RD_PROD_INFO?code=A-48-41", { timeout: 30000 });
await page.waitForTimeout(4500);
const has = await page.evaluate(() => {
  const labels = [...document.querySelectorAll('td')].filter((td) => (td.textContent || '').trim() === '产品名称');
  return labels.map((td) => ({ label: true, hasInput: !!(td.nextElementSibling && td.nextElementSibling.querySelector('input')), ph: td.nextElementSibling && td.nextElementSibling.querySelector('input') ? td.nextElementSibling.querySelector('input').placeholder : null }));
});
console.log(JSON.stringify(has, null, 2));
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-name-spec-carry-20261210/round-17-8090-prodinfo.png' }));
