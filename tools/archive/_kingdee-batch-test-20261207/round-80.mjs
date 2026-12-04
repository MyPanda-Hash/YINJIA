const task = await takeOverTaskSpace(42);
const page = task.page("p1");

async function clickText(text, { maxY, wait = 1500, minW = 20, maxH = 46, first = false } = {}) {
  const a = await page.evaluate(({ t, maxY, minW, maxH, first }) => {
    const cand = [...document.querySelectorAll("a,div,span,li")].filter((e) => {
      const x = (e.textContent || "").trim();
      const b = e.getBoundingClientRect();
      return x === t && b.width > minW && b.height > 12 && b.height < maxH && (!maxY || b.y < maxY);
    });
    if (!cand.length) return null;
    const el = first ? cand[0] : cand[cand.length - 1];
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), n: cand.length };
  }, { t: text, maxY, minW, maxH, first });
  if (!a) return false;
  await page.mouse.click(a.x, a.y, { label: text });
  await page.waitForTimeout(wait);
  return true;
}

// 切到销售出库单页签
const tab = await page.evaluate(() => {
  const cand = [...document.querySelectorAll("div,span,a")].filter((e) => {
    const t = (e.textContent || "").trim();
    const b = e.getBoundingClientRect();
    return t === "销售出库单" && b.y < 70 && b.width > 40 && b.width < 160 && b.height > 12;
  });
  if (!cand.length) return null;
  const el = cand.find((e) => e.getBoundingClientRect().height < 40) || cand[0];
  const b = el.getBoundingClientRect();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
});
console.log("tab:", JSON.stringify(tab));
if (tab) await page.mouse.click(tab.x, tab.y, { label: "销售出库单页签" });
await page.waitForTimeout(4000);

console.log("选源单:", await clickText("选源单", { maxY: 140 }));
console.log("选销售订单:", await clickText("选销售订单", { wait: 6000 }));
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/61-picker5.png" });
const st = await page.evaluate(() => ({
  dialogText: (document.getElementById("dialogShow")?.innerText || "").replace(/\s+/g, " ").slice(0, 700),
}));
console.log(JSON.stringify(st, null, 1));
