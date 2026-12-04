const task = await takeOverTaskSpace(42);
const page = task.page("p1");
// 刷新列表
const r = await page.evaluate(() => {
  const cand = [...document.querySelectorAll("a,div,span")].filter((e) => {
    const t = (e.textContent || "").trim();
    const b = e.getBoundingClientRect();
    return t === "刷新" && b.width > 20 && b.width < 90 && b.height > 15 && b.height < 45;
  });
  if (!cand.length) return false;
  const b = cand[cand.length - 1].getBoundingClientRect();
  window.__refreshPos = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  return window.__refreshPos;
});
console.log("refresh pos:", JSON.stringify(r));
if (r) await page.mouse.click(r.x, r.y, { label: "刷新列表" });
await page.waitForTimeout(6000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/76-list-refresh.png" });
const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(-400));
console.log(t);
