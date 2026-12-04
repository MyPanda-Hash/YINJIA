// round-10.mjs — 生产工单·列表:日期范围收窄后,格内数与列头仍对得上(row.__dp 下标对齐),再恢复默认
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

await page.goto("http://localhost:5173/#/prod/plan/workOrderList", { timeout: 30000 });
await page.waitForTimeout(4500);

const openDateDialog = async () => {
  await page.evaluate(() => document.querySelector(".dp-view .el-dropdown__caret-button")?.click());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "日期列设置");
    if (it) it.click();
  });
  await page.waitForTimeout(800);
};
const closeDateDialog = async () => {
  await page.evaluate(() => {
    const dlg = document.querySelector(".dp-view-dlg");
    const b = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => (x.textContent || "").trim() === "关闭");
    if (b) b.click();
  });
  await page.waitForTimeout(500);
};
const view = () => page.evaluate(() => ({
  heads: [...document.querySelectorAll(".el-table__header .dp-head .dp-date")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()),
  firstRow: [...document.querySelectorAll(".el-table__body tr")][0]
    ? [...[...document.querySelectorAll(".el-table__body tr")][0].querySelectorAll("td .dp-plan, td .dp-out-fill")].map((el) => (el.textContent || "").trim())
    : [],
  btn: (document.querySelector(".dp-view")?.textContent || "").replace(/\s+/g, " ").trim(),
}));

// ① 设一个只覆盖部分日期列的范围(11-25 ~ 12-04)⇒ 前几列被截掉,检验下标仍对齐
await openDateDialog();
await page.fill(".dp-set-picker input >> nth=0", "2026-11-25");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
await page.fill(".dp-set-picker input >> nth=1", "2026-12-04");
await page.keyboard.press("Enter");
await page.waitForTimeout(900);
await closeDateDialog();
console.log("① 范围 11-25~12-04:", JSON.stringify(await view()));

// ② 点第 1 行里每个「非斜杠」日期格:格内文字 vs 编辑框预填值(计划值)
const checks = await page.evaluate(async () => {
  const row = [...document.querySelectorAll(".el-table__body tr")][0];
  if (!row) return { error: "无数据行" };
  const cells = [...row.querySelectorAll("td .dp-plan, td .dp-out-fill")];
  const out = [];
  for (let i = 0; i < cells.length; i++) {
    const text = (cells[i].textContent || "").trim();
    out.push({ i, text });
  }
  return { cells: out.length, out };
});
console.log("② 第一行日期格:", JSON.stringify(checks));

// ③ 用真实点击验证第一个有数字的格子:点开编辑框,读预填值,再 Esc 退出
const idx = await page.evaluate(() => {
  const row = [...document.querySelectorAll(".el-table__body tr")][0];
  const cells = [...row.querySelectorAll("td .dp-plan")];
  return cells.findIndex((c) => (c.textContent || "").trim() && (c.textContent || "").trim() !== "/");
});
if (idx >= 0) {
  const meta = await page.evaluate((i) => {
    const row = [...document.querySelectorAll(".el-table__body tr")][0];
    const cell = row.querySelectorAll("td .dp-plan")[i];
    const td = cell.closest("td");
    const tds = [...row.querySelectorAll("td")];
    return { text: (cell.textContent || "").trim(), col: tds.indexOf(td) };
  }, idx);
  await page.evaluate((i) => {
    const row = [...document.querySelectorAll(".el-table__body tr")][0];
    row.querySelectorAll("td .dp-plan")[i]?.click();
  }, idx);
  await page.waitForTimeout(700);
  const inputVal = await page.evaluate(() => document.querySelector(".dp-input input")?.value ?? "(没有编辑框)");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  console.log("③ 点格子:", JSON.stringify({ ...meta, inputVal }));
}

// ④ 收尾:清空范围 + 恢复默认
await openDateDialog();
await page.evaluate(() => {
  const dlg = document.querySelector(".dp-view-dlg");
  const b = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => (x.textContent || "").trim() === "恢复默认");
  if (b) b.click();
});
await page.waitForTimeout(900);
await closeDateDialog();
console.log("④ 恢复默认:", JSON.stringify(await view()));
const prefs = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")).map((k) => [k, localStorage.getItem(k)])));
console.log("本机偏好:", JSON.stringify(prefs));
