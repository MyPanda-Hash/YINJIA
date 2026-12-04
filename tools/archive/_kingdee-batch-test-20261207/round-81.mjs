const task = await takeOverTaskSpace(42);
const page = task.page("p1");

// 1) 勾选该行
const row = await page.evaluate(() => {
  const d = document.getElementById("dialogShow");
  if (!d) return null;
  const cand = [...d.querySelectorAll("div,span,td")].filter((e) => (e.textContent || "").trim() === "XSDD-20261204-00002");
  if (!cand.length) return null;
  const b = cand[0].getBoundingClientRect();
  return { x: Math.round(b.x), y: Math.round(b.y + b.height / 2), h: Math.round(b.height) };
});
console.log("row:", JSON.stringify(row));
if (row) {
  // 行首复选框在单号左侧
  await page.mouse.click(row.x - 18, row.y, { label: "勾选源单行" });
  await page.waitForTimeout(1500);
}
const selText = await page.evaluate(() => {
  const t = document.body.innerText.replace(/\s+/g, " ");
  const i = t.lastIndexOf("已选");
  return t.slice(i, i + 40);
});
console.log("selection:", selText);

// 2) 确定
const ok = await page.evaluate(() => {
  const d = document.getElementById("dialogShow");
  if (!d) return false;
  const btn = [...d.querySelectorAll("a,button,div,span")].find((e) => (e.textContent || "").trim() === "确定" && e.getBoundingClientRect().height > 12);
  if (!btn) return false;
  btn.click();
  return true;
});
console.log("确定:", ok);
await page.waitForTimeout(7000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/62-after-select-source.png" });
const grid = await page.evaluate(() => {
  const t = document.body.innerText.replace(/\s+/g, " ");
  const i = t.indexOf("商品信息");
  return t.slice(i, i + 420);
});
console.log(grid);
