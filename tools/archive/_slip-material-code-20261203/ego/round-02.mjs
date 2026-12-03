// round-02:打印代理(真出纸那条路)落出来的 PDF —— 八列版式目检
// PDF 由 deploy/print-agent/print-agent.ps1 -Mode Pdf 生成(见同目录 README)
const task = await taskSpace("slip-material-code-20261203");
const page = task.page("p1");
const restore = async () => {
  try {
    const w = await page.cdp("Browser.getWindowForTarget", {});
    if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
    await page.waitForTimeout(400);
  } catch (e) {}
};

const pdf = "file:///C:/Users/Lenovo/AppData/Local/Temp/agent-test-20261203/out/GD-2026-11-0038_L1_20261203-182414-913.pdf";
await page.goto(pdf, { timeout: 40000 });
await page.waitForTimeout(6000);
await restore();
await page.waitForTimeout(600);
await page.screenshot({ path: "D:/YINJIA-main/tools/archive/_slip-material-code-20261203/shot-02-agent-pdf.png" });
console.log('DONE');
