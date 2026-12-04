const task = await taskSpace("mix-confirm-diag");
const page = task.page("p1");
const OUT = "D:/YINJIA-main/_scratch/ego-mix-confirm-20261204";

async function shot(name) {
  try {
    const w = await page.cdp("Browser.getWindowForTarget", {});
    if (w && w.windowId) {
      await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
    }
    await page.waitForTimeout(400);
  } catch { /* ignore */ }
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

// 混料记录面板:应只剩 1 张单(PL2610210002),草稿不再出现,配料人/确认人为姓名
await page.goto("http://36.140.66.163:8090/#/panelx/list/WO_MIXING_LIST", { timeout: 45000 });
await page.waitForTimeout(3500);
await shot("after-deploy-records");

const info = await page.evaluate(() => {
  const txt = document.body.innerText || "";
  const rows = Array.from(document.querySelectorAll(".el-table__body tr")).map((tr) => tr.innerText.replace(/\s+/g, " ").trim());
  return { hasDraftWord: txt.includes("未保存"), rowsSample: rows.slice(0, 6), total: rows.length };
});
console.log(JSON.stringify(info, null, 1));
console.log(await page.snapshot());
