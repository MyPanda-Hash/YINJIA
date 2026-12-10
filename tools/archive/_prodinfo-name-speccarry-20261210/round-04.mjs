const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
await page.goto("http://localhost:5173/#/panelx/list/RD_SPEC_DOC?docNo=SD-2026-10-0009", { timeout: 30000 });
await page.waitForTimeout(4500);
const info = await page.evaluate(() => {
  const grab = (labelText) => {
    const label = [...document.querySelectorAll('td.rs-label')].find((td) => (td.textContent || '').trim() === labelText);
    if (!label) return null;
    const cell = label.nextElementSibling;
    const input = cell && cell.querySelector('input, textarea');
    return { label: labelText, text: (cell && cell.innerText || '').replace(/\s+/g, ' ').trim(), value: input ? input.value : null };
  };
  return {
    hash: location.hash,
    title: document.title,
    no: grab('产品编号'),
    name: grab('产品名称'),
    category: grab('产品类别'),
    custCode: grab('客户编码'),
    custProj: grab('客户（项目）名称'),
    body: document.body.innerText.slice(0, 200)
  };
});
console.log(JSON.stringify(info, null, 2));
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-name-spec-carry-20261210/round-04-spec.png' }));
