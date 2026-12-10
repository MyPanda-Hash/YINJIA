const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
await page.click('text="312"');
await page.waitForTimeout(600);
await page.click('text="确定"');
await page.waitForTimeout(3000);
const vals = await page.evaluate(() => {
  const out = {};
  for (const label of ['产品编号','产品名称','产品类别','客户料号','客户编码','客户（项目）名称','应用场景']) {
    const td = [...document.querySelectorAll('td')].find((t) => (t.textContent || '').trim() === label);
    const cell = td && td.nextElementSibling;
    const input = cell && cell.querySelector('input, textarea');
    out[label] = input ? input.value : (cell ? (cell.innerText || '').replace(/\s+/g, ' ').trim() : null);
  }
  return out;
});
console.log(JSON.stringify(vals, null, 2));
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-name-spec-carry-20261210/round-09-pick-312.png' }));
