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

// 清掉现有登录态(当前是测试库),重新登录正式库
await page.goto("http://localhost:5173/#/login", { timeout: 60000 });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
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
const fillResult = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    s.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const ins = [...document.querySelectorAll("input")];
  const a = ins.find((i) => (i.placeholder || "").includes("账号"));
  const p = ins.find((i) => (i.placeholder || "").includes("密码"));
  if (!a || !p) return { error: "login inputs not found", count: ins.length, phs: ins.map((i) => i.placeholder) };
  setVal(a, "admin");
  setVal(p, "123456");
  return { ok: true, factory: [...document.querySelectorAll(".el-select")].map((s) => (s.textContent || "").trim()).slice(0, 3) };
});
console.log("login: " + JSON.stringify({ factory, fillResult }, null, 2));
await page.waitForTimeout(300);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"));
  btn?.click();
});
await page.waitForTimeout(7000);
console.log("after login url: " + (await page.url()));
console.log("factory head: " + JSON.stringify(await page.evaluate(() => (document.body.innerText || "").split("\n").slice(0, 6))));

// ── ① 检验数据记录:有规格的正式库记录 JYSJ-2026-11-0003(端盖 QY下盖PCP-CYJ)──
await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0003", { timeout: 60000 });
await page.waitForTimeout(6000);
try { await page.waitForSelector(".qc-rec-sheet", { state: "visible", timeout: 25000 }); }
catch { console.log("WARN: .qc-rec-sheet 未出现"); }
await page.waitForTimeout(1500);
await restoreWindow();
const recInfo = await page.evaluate(() => {
  const rows = [...document.querySelectorAll(".qc-rec-sheet .qr-head-table tr")];
  return {
    url: location.hash,
    login: (document.body.innerText || "").split("\n").slice(0, 4),
    docTitle: document.title,
    headRows: rows.map((tr) => [...tr.querySelectorAll("th,td")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())),
    headInputs: [...document.querySelectorAll(".qc-rec-sheet .qr-head-table input")].map((i) => ({ ph: i.placeholder, v: i.value })),
  };
});
console.log("QC_INSP_REC: " + JSON.stringify(recInfo, null, 2));
await page.screenshot({ path: shotDir + "/round-02-qc-insp-rec.png" });

// ── ② 不合格品处理单(来料):TCI-2026-11-0001(端盖 QY下盖PCP-CYJ)──
await page.goto("http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0001", { timeout: 60000 });
await page.waitForTimeout(6000);
try { await page.waitForSelector(".approval-sheet", { state: "visible", timeout: 25000 }); }
catch { console.log("WARN: .approval-sheet 未出现"); }
await page.waitForTimeout(1500);
await restoreWindow();
const tcInfo = await page.evaluate(() => {
  const rows = [...document.querySelectorAll(".approval-sheet .q-pairs")];
  return {
    url: location.hash,
    docTitle: document.title,
    rows: rows.map((r) => [...r.querySelectorAll(".q-label,.q-value")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())),
    inputs: [...document.querySelectorAll(".approval-sheet input")].map((i) => i.value).filter(Boolean),
  };
});
console.log("QC_TC_IN: " + JSON.stringify(tcInfo, null, 2));
await page.screenshot({ path: shotDir + "/round-02-qc-tc-in.png" });

await task.finish({ keep: [] });
