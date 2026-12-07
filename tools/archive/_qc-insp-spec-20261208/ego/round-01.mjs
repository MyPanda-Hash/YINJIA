const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/vigna/ego/qc-insp-spec-20261208";

async function restoreWindow() {
  try {
    const w = await page.cdp("Browser.getWindowForTarget", {});
    if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
    await page.waitForTimeout(400);
  } catch (e) { console.log("restore window skip: " + e.message); }
}

// ── 登录(登录工厂 = YINJIA-MES 正式库)──
await page.goto("http://localhost:5173/#/login", { timeout: 60000 });
await page.waitForTimeout(2500);
const factory = await page.evaluate(() => {
  const sel = [...document.querySelectorAll(".el-select")].find((s) => (s.textContent || "").includes("YINJIA"));
  if (!sel) return { error: "factory select not found", texts: [...document.querySelectorAll(".el-select")].map((s) => (s.textContent || "").trim()) };
  sel.querySelector("input")?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  return { opened: true, before: (sel.textContent || "").trim() };
});
await page.waitForTimeout(700);
await page.evaluate(() => {
  const items = [...document.querySelectorAll(".el-select-dropdown__item")];
  const target = items.find((li) => (li.textContent || "").trim() === "YINJIA-MES")
    || items.find((li) => { const t = (li.textContent || "").trim(); return t.includes("YINJIA-MES") && !t.includes("测试"); });
  target?.click();
});
await page.waitForTimeout(500);
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    s.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const ins = [...document.querySelectorAll("input")];
  setVal(ins.find((i) => (i.placeholder || "").includes("账号")), "admin");
  setVal(ins.find((i) => (i.placeholder || "").includes("密码")), "123456");
});
await page.waitForTimeout(200);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"));
  btn?.click();
});
await page.waitForTimeout(6000);
console.log("after login url: " + (await page.url()));

// ── ① 检验数据记录:抬头应出现「规格型号」(JYSJ-2026-11-0003 端盖 QY下盖PCP-CYJ)──
await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0003", { timeout: 60000 });
await page.waitForTimeout(3500);
try { await page.waitForSelector(".qc-rec-sheet", { state: "visible", timeout: 25000 }); }
catch { console.log("WARN: .qc-rec-sheet 未出现"); }
await page.waitForTimeout(1200);
await restoreWindow();
const recInfo = await page.evaluate(() => {
  const rows = [...document.querySelectorAll(".qc-rec-sheet .qr-head-table tr")];
  return {
    headerRows: rows.map((tr) => [...tr.querySelectorAll("th,td")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())),
    // 值格优先读控件值,不是读文本节点
    inputs: [...document.querySelectorAll(".qc-rec-sheet .qr-head-table input")].map((i) => ({ ph: i.placeholder, v: i.value })),
    title: (document.querySelector(".qc-rec-sheet .qr-title")?.textContent || "").trim(),
  };
});
console.log("QC_INSP_REC: " + JSON.stringify(recInfo, null, 2));
await page.screenshot({ path: shotDir + "/round-01-qc-insp-rec.png" });

// ── ② 不合格品处理单(来料):表头应出现「规格型号」──
await page.goto("http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0001", { timeout: 60000 });
await page.waitForTimeout(3500);
try { await page.waitForSelector(".approval-sheet", { state: "visible", timeout: 25000 }); }
catch { console.log("WARN: .approval-sheet 未出现"); }
await page.waitForTimeout(1200);
await restoreWindow();
const tcInfo = await page.evaluate(() => {
  const sheet = document.querySelector(".approval-sheet");
  const rows = [...document.querySelectorAll(".approval-sheet .q-pairs")];
  return {
    title: (sheet?.querySelector(".as-title")?.textContent || "").trim(),
    rows: rows.map((r) => [...r.querySelectorAll(".q-label,.q-value")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())),
    inputs: [...document.querySelectorAll(".approval-sheet input")].map((i) => ({ v: i.value })).filter((x) => x.v),
  };
});
console.log("QC_TC_IN: " + JSON.stringify(tcInfo, null, 2));
await page.screenshot({ path: shotDir + "/round-02-qc-tc-in.png" });

await task.finish({ keep: [] });
