const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/vigna/ego/qc-insp-spec-20261208";

// 切到测试库登录
await page.goto("http://localhost:5173/#/login", { timeout: 60000 });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.goto("http://localhost:5173/#/login", { timeout: 60000 });
await page.waitForTimeout(2500);
await page.evaluate(() => {
  const sel = [...document.querySelectorAll(".el-select")].find((s) => (s.textContent || "").includes("YINJIA"));
  sel?.querySelector("input")?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
});
await page.waitForTimeout(700);
const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll(".el-select-dropdown__item")];
  const target = items.find((li) => (li.textContent || "").trim().includes("测试库"));
  target?.click();
  return target ? (target.textContent || "").trim() : null;
});
console.log("factory picked: " + picked);
await page.waitForTimeout(500);
const fill = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    s.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const ins = [...document.querySelectorAll("input")];
  const a = ins.find((i) => (i.placeholder || "").includes("账号"));
  const p = ins.find((i) => (i.placeholder || "").includes("密码"));
  if (!a || !p) return { error: "no inputs" };
  setVal(a, "admin"); setVal(p, "123456");
  return { ok: true };
});
console.log("fill: " + JSON.stringify(fill));
await page.waitForTimeout(200);
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"))?.click());
await page.waitForTimeout(7000);
console.log("after login: " + JSON.stringify(await page.evaluate(() => (document.body.innerText || "").split("\n").slice(0, 5))));

await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0002", { timeout: 60000 });
await page.waitForTimeout(7000);
const info = await page.evaluate(() => {
  const sheet = document.querySelector(".qc-rec-sheet");
  return {
    title: document.title,
    header: [...document.querySelectorAll(".qc-rec-sheet .qr-head-table tr")].map((tr) => [...tr.querySelectorAll("th,td")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())),
    buttons: [...document.querySelectorAll("button")].map((b) => (b.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 40),
    rightRail: [...document.querySelectorAll(".approval-side button, .side-btns button, .el-button")].map((b) => (b.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean),
    statusText: (document.querySelector(".approval-status")?.textContent || "").trim(),
  };
});
console.log("JYSJ-2026-11-0002: " + JSON.stringify(info, null, 2));
await page.screenshot({ path: shotDir + "/round-05-rec-pending.png" });
await task.finish({ keep: [] });
