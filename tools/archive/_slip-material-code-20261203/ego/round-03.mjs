// round-03:三张扫码单(其他领料 / 生产退料 / 其他退料)的代理 PDF 目检
// 数据是真单(见 fetch-payloads.ps1),版式由 deploy/print-agent/print-agent.ps1 v1.2.2 画出来
const task = await taskSpace("slip-material-code-20261203");
const page = task.page("p1");
const restore = async () => {
  try {
    const w = await page.cdp("Browser.getWindowForTarget", {});
    if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
    await page.waitForTimeout(400);
  } catch (e) {}
};
const base = "file:///D:/YINJIA-main/tools/archive/_slip-material-code-20261203/";
const shots = [
  ["pdf-其他领料单-QTCK-20260908-01109.pdf", "shot-03-other-pick.png"],
  ["pdf-生产退料单-TL-2026-11-0013.pdf", "shot-04-mat-ret.png"],
  ["pdf-其他退料单-TL-2026-11-0008.pdf", "shot-05-other-ret.png"],
];
for (const [pdf, png] of shots) {
  await page.goto(base + encodeURIComponent(pdf), { timeout: 40000 });
  await page.waitForTimeout(5000);
  await restore();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "D:/YINJIA-main/tools/archive/_slip-material-code-20261203/" + png });
  console.log("SHOT " + png);
}
console.log("DONE");
