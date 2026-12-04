const task = await takeOverTaskSpace(42);
const page = task.page("p1");
await page.mouse.click(710, 137, { label: "审核" });
await page.waitForTimeout(7000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/78-audit2.png" });
const t = await page.evaluate(() => {
  const s = document.body.innerText.replace(/\s+/g, " ");
  return {
    hasAudit: s.includes("已审核"),
    head: s.slice(0, 260),
    dialog: (document.getElementById("dialogShow")?.innerText || "").replace(/\s+/g, " ").slice(0, 160),
  };
});
console.log(JSON.stringify(t, null, 1));
