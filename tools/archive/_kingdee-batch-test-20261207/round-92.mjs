const task = await takeOverTaskSpace(42);
const page = task.page("p1");
const ok = await page.evaluate(() => {
  const d = document.getElementById("dialogShow");
  if (!d) return false;
  const btn = [...d.querySelectorAll("a,button,div,span")].find((e) => (e.textContent || "").trim() === "确定" && e.getBoundingClientRect().height > 12);
  if (!btn) return false;
  btn.click();
  return true;
});
console.log("确定:", ok);
await page.waitForTimeout(6000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/69-split-rows.png" });
const t = await page.evaluate(() => {
  const s = document.body.innerText.replace(/\s+/g, " ");
  const i = s.indexOf("商品信息");
  return s.slice(i, i + 500);
});
console.log(t);
