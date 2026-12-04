const task = await takeOverTaskSpace(42);
const page = task.page("p1");

async function railItemY(label) {
  return await page.evaluate((t) => {
    const el = [...document.querySelectorAll("div")].find((e) => {
      const b = e.getBoundingClientRect();
      return e.textContent.trim() === t && b.x < 130 && b.width > 100 && b.width < 140 && b.y > 40 && b.y < 690;
    });
    return el ? Math.round(el.getBoundingClientRect().y + 17) : null;
  }, label);
}

async function openModule(itemText, railLabel) {
  const y = await railItemY(railLabel);
  if (!y) return { ok: false, why: "rail not found " + railLabel };
  await page.mouse.move(27, y, { label: "hover " + railLabel });
  await page.waitForTimeout(1800);
  const r = await page.evaluate((t) => {
    const cand = [...document.querySelectorAll("div,span,a,li")].filter((e) => {
      const txt = (e.textContent || "").trim();
      const b = e.getBoundingClientRect();
      return txt === t && b.x > 130 && b.x < 620 && b.width > 25 && b.width < 160 && b.height > 12 && b.height < 40;
    });
    if (!cand.length) return { ok: false, seen: document.body.innerText.includes(t) };
    cand[cand.length - 1].click();
    return { ok: true, n: cand.length };
  }, itemText);
  await page.waitForTimeout(6000);
  return r;
}

const r = await openModule("销售出库", "销售管理");
console.log("open 销售出库:", JSON.stringify(r));
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/42-saleout-list.png" });
const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 600));
console.log(t);
