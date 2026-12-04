const task = await takeOverTaskSpace(42);
const page = task.page("p1");
const y = await page.evaluate(() => {
  const el = [...document.querySelectorAll("div")].find((e) => {
    const b = e.getBoundingClientRect();
    return e.textContent.trim() === "销售管理" && b.x < 130 && b.width > 100 && b.width < 140 && b.y > 40 && b.y < 690;
  });
  return el ? Math.round(el.getBoundingClientRect().y + 17) : null;
});
await page.mouse.move(27, y, { label: "hover 销售管理" });
await page.waitForTimeout(2000);
const pos = await page.evaluate(() => {
  const cand = [...document.querySelectorAll("span,div,a")].filter((e) => {
    const t = (e.textContent || "").trim();
    const b = e.getBoundingClientRect();
    return t === "销售出库" && b.x > 130 && b.w !== 0 && b.width > 100 && b.height > 15 && b.height < 40;
  });
  if (!cand.length) return null;
  const b = cand[cand.length - 1].getBoundingClientRect();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
});
console.log("pos", JSON.stringify(pos));
if (pos) await page.mouse.click(pos.x, pos.y, { label: "打开销售出库" });
await page.waitForTimeout(7000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/43-saleout-list.png" });
const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(-700));
console.log(t);
