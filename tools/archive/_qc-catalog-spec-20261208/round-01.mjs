const task = await taskSpace("qc-catalog-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/Lenovo/ego/qc-catalog-spec-20261208";

await page.goto("http://localhost:5173/#/panelx/list/QC_CATALOG", { timeout: 60000 });
await page.waitForTimeout(5000);

// 会话过期会落回登录页:填 admin/123456 进系统(登录工厂保持默认 YJ = 正式库)
const isLogin = await page.evaluate(() => {
  const ins = [...document.querySelectorAll("input")];
  return ins.some((i) => (i.placeholder || "").includes("账号"));
});
if (isLogin) {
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
    const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"));
    if (btn) btn.click();
  });
  await page.waitForTimeout(6000);
  await page.goto("http://localhost:5173/#/panelx/list/QC_CATALOG", { timeout: 60000 });
  await page.waitForTimeout(5000);
}

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(500);
} catch (e) {
  console.log("restore window skip: " + e.message);
}

await page.screenshot({ path: shotDir + "/round-01.png" });

const info = await page.evaluate(() => {
  const table = document.querySelector(".cs-table");
  if (!table) return { found: false, hash: location.hash, title: document.title, bodyHead: (document.body.innerText || "").slice(0, 300) };
  const headerRows = [...table.querySelectorAll("thead tr")].map((tr) =>
    [...tr.querySelectorAll("th")].map((th) => (th.textContent || "").replace(/\s+/g, " ").trim()));
  const rows = [...table.querySelectorAll("tbody tr")].slice(0, 8).map((tr) =>
    [...tr.querySelectorAll("td")].map((td) => (td.textContent || "").replace(/\s+/g, " ").trim()));
  return { found: true, hash: location.hash, headerRows, rows };
});
console.log(JSON.stringify(info, null, 2));

await task.finish({ keep: [] });
