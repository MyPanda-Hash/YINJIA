const task = await taskSpace("qc-catalog-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/Lenovo/ego/qc-catalog-spec-20261208";

await page.goto("http://localhost:5173/#/login", { timeout: 60000 });
await page.waitForTimeout(2500);

// 打开「登录工厂」下拉,列出候选(要选正式库 YINJIA-MES,不是 YINJIA-MES · 测试库)
const options = await page.evaluate(() => {
  const selects = [...document.querySelectorAll(".el-select")];
  // 工厂选择:显示文本里带 YINJIA 的那个(语言选择器显示的是「简体中文」)
  const sel = selects.find((s) => (s.textContent || "").includes("YINJIA"));
  if (!sel) return { error: "factory select not found", texts: selects.map((s) => (s.textContent || "").trim()) };
  const input = sel.querySelector("input");
  input && input.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  return { opened: true, before: (sel.textContent || "").trim() };
});
await page.waitForTimeout(800);
const opts = await page.evaluate(() => [...document.querySelectorAll(".el-select-dropdown__item")].map((li, i) => ({ i, text: (li.textContent || "").trim() })));
console.log(JSON.stringify({ options, opts }, null, 2));

// 选中正式库(文本恰为「YINJIA-MES」,不含「测试」)
const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll(".el-select-dropdown__item")];
  const target = items.find((li) => {
    const t = (li.textContent || "").trim();
    return t === "YINJIA-MES";
  }) || items.find((li) => {
    const t = (li.textContent || "").trim();
    return t.includes("YINJIA-MES") && !t.includes("测试");
  });
  if (!target) return { picked: null };
  target.click();
  return { picked: (target.textContent || "").trim() };
});
await page.waitForTimeout(600);
const afterPick = await page.evaluate(() => {
  const sel = [...document.querySelectorAll(".el-select")].find((s) => (s.textContent || "").includes("YINJIA"));
  return { factoryText: sel ? (sel.textContent || "").trim() : null };
});
console.log(JSON.stringify({ picked, afterPick }, null, 2));

// 填账号密码并进入系统
await page.fill('input[placeholder*="账号"]', "admin");
await page.fill('input[placeholder*="密码"]', "123456");
await page.waitForTimeout(300);
await page.click("text=进入系统");
await page.waitForTimeout(6000);
console.log(await page.url());

await page.goto("http://localhost:5173/#/panelx/list/QC_CATALOG", { timeout: 60000 });
await page.waitForTimeout(3000);
try {
  await page.waitForSelector(".cs-table", { state: "visible", timeout: 25000 });
} catch {
  console.log("WARN: .cs-table 未出现");
}
await page.waitForTimeout(1500);

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
} catch (e) {
  console.log("restore window skip: " + e.message);
}

const info = await page.evaluate(() => {
  const table = document.querySelector(".cs-table");
  const factory = [...document.querySelectorAll(".factory .factory-name")].map((n) => (n.textContent || "").trim());
  const trs = table ? [...table.querySelectorAll("tbody tr")] : [];
  return {
    factoryNames: factory,
    header: table ? [...table.querySelectorAll("thead tr")].map((tr) => [...tr.querySelectorAll("th")].map((th) => (th.textContent || "").trim())) : [],
    rowCount: trs.length,
    firstRows: trs.slice(0, 8).map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent || "").replace(/\s+/g, " ").trim())),
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: shotDir + "/round-06.png" });

await task.finish({ keep: [] });
