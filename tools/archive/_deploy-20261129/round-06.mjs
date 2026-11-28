const task = await taskSpace(1);
let page = task.page("p1");
await new Promise((r) => setTimeout(r, 12000));
try {
  await page.reload({ timeout: 30000 });
  await page.waitForTimeout(4000);
  console.log("RELOAD_OK=" + await page.url());
} catch (e) {
  console.log("RELOAD_FAIL=" + String(e).slice(0, 120));
  try { await page.close() } catch {}
  page = await task.newPage();
  await page.goto("http://36.140.66.163:8090/#/panelx/list/SALE_OUT");
  await page.waitForTimeout(4000);
  console.log("NEWPAGE=" + page.label + " " + await page.url());
}
const ok = await page.evaluate(() => ({ title: document.title, rows: document.querySelectorAll('.el-table__body tbody tr').length, err: [...document.querySelectorAll('.el-message--error,.el-alert')].map((x)=>x.innerText.trim()) }))
console.log("AFTER=" + JSON.stringify(ok))
const shot = await page.screenshot({ path: "D:/workspace/yinjia/tools/archive/_deploy-20261129/round-06-recovered.png" })
console.log("SHOT=" + shot)
