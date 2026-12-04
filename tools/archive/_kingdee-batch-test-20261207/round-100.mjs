const task = await takeOverTaskSpace(42);
const page = task.page("p1");
const cell = await page.evaluate(() => {
  const cand = [...document.querySelectorAll("div,span,td")].filter((e) => (e.textContent || "").trim() === "XSCK-20261204-00001");
  if (!cand.length) return null;
  const b = cand[0].getBoundingClientRect();
  return { x: Math.round(b.x + 10), y: Math.round(b.y + b.height / 2) };
});
console.log("cell:", JSON.stringify(cell));
if (cell) await page.mouse.click(cell.x, cell.y, { label: "选中出库单" });
await page.waitForTimeout(2000);
const audit = await page.evaluate(() => {
  const cand = [...document.querySelectorAll("a,div,span")].filter((e) => {
    const t = (e.textContent || "").trim();
    const b = e.getBoundingClientRect();
    return t === "审核" && b.width > 20 && b.width < 110 && b.height > 15 && b.height < 45 && b.y < 140;
  });
  if (!cand.length) return null;
  const b = cand[cand.length - 1].getBoundingClientRect();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
});
console.log("audit:", JSON.stringify(audit));
if (audit) await page.mouse.click(audit.x, audit.y, { label: "审核出库单" });
await page.waitForTimeout(6000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/77-audited.png" });
const t = await page.evaluate(() => {
  const s = document.body.innerText.replace(/\s+/g, " ");
  const i = s.indexOf("XSCK-20261204-00001");
  return i >= 0 ? s.slice(i, i + 260) : s.slice(-260);
});
console.log(t);
