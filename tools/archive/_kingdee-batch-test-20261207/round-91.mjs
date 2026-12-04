const task = await takeOverTaskSpace(42);
const page = task.page("p1");
const pos = await page.evaluate(() => {
  const d = document.getElementById("dialogShow");
  if (!d) return null;
  const cand = [...d.querySelectorAll("a,button,div,span")].filter((e) => {
    const t = (e.textContent || "").trim();
    const b = e.getBoundingClientRect();
    return t === "自动分配" && b.width > 30 && b.width < 120 && b.height > 12 && b.height < 40;
  });
  if (!cand.length) return null;
  const b = cand[0].getBoundingClientRect();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
});
console.log("自动分配:", JSON.stringify(pos));
if (pos) await page.mouse.click(pos.x, pos.y, { label: "自动分配" });
await page.waitForTimeout(3000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/68-auto-alloc.png" });
const t = await page.evaluate(() => (document.getElementById("dialogShow")?.innerText || "").replace(/\s+/g, " ").slice(0, 700));
console.log(t);
