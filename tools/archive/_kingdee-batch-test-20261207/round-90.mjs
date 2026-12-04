const task = await takeOverTaskSpace(42);
const page = task.page("p1");
await page.mouse.move(600, 527);
await page.waitForTimeout(600);
await page.mouse.click(739, 527, { label: "点开批次选择" });
await page.waitForTimeout(6000);
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/67-batch-picker.png" });
const st = await page.evaluate(() => {
  const dlg = document.getElementById("dialogShow");
  return { dialog: !!dlg, dialogText: (dlg?.innerText || "").replace(/\s+/g, " ").slice(0, 800), tail: document.body.innerText.replace(/\s+/g, " ").slice(-300) };
});
console.log(JSON.stringify(st, null, 1));
