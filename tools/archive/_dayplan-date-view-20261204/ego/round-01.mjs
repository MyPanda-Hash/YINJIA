// round-01.mjs — 工单排产:确认新「日期」控件出现,并列出左栏产线(挑一条日期列多的线继续验)
const SPACE_ID = null;
const task = SPACE_ID === null ? await taskSpace("工单排产-日期列显示-20261204") : await taskSpace(SPACE_ID);
const page = (await task.pages())[0] || (await task.newPage());
console.log({ taskSpaceId: task.spaceId, page: page.label });

await page.goto("http://localhost:5173/#/prod/plan/workOrderBoard", { timeout: 30000 });
await page.waitForTimeout(4000);

// 会话过期 ⇒ 自动登录(admin/123456,登录工厂用默认 YJ 正式库)
const login = await page.evaluate(() => !document.querySelector(".wb-head") && !!document.querySelector("input[placeholder*='账号']"));
if (login) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      s.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const ins = [...document.querySelectorAll("input")];
    const acc = ins.find((i) => (i.placeholder || "").includes("账号"));
    const pwd = ins.find((i) => (i.placeholder || "").includes("密码"));
    if (acc) setVal(acc, "admin");
    if (pwd) setVal(pwd, "123456");
    const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"));
    if (btn) btn.click();
  });
  await page.waitForTimeout(5000);
  await page.goto("http://localhost:5173/#/prod/plan/workOrderBoard", { timeout: 30000 });
  await page.waitForTimeout(4000);
}

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(400);
} catch (e) { console.log("restore skip: " + e.message); }

const info = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();
  const head = document.querySelector(".wb-head");
  return {
    hash: location.hash,
    title: document.title,
    blockTitle: txt(document.querySelector(".wb-block-title")),
    headButtons: head ? [...head.querySelectorAll("button")].map(txt) : [],
    dateBtn: txt(document.querySelector(".dp-view")),
    lineGroups: [...document.querySelectorAll(".wb-shop-group")].map(txt),
    lines: [...document.querySelectorAll(".wb-line")].map((el) => ({
      name: txt(el.querySelector(".wb-line-name")),
      qty: txt(el.querySelector(".wb-qty")),
      sub: txt(el.querySelector(".wb-line-sub")),
    })),
    prefs: Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")),
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-01.png" });
