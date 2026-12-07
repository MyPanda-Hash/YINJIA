// round-01:5173(源码版,正式库 YJ)打开「品质管理」飞层,看 不合格品处理单(来料) 落在哪一列。
const task = await taskSpace("菜单-不合格品处理单(来料)搬进质量单据")
const page = task.page("p1")

await page.goto("http://localhost:5173/#/", { timeout: 60000 })
await page.waitForTimeout(5000)

const login = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"))
  return { hasLoginBtn: !!btn }
})
console.log("login-probe " + JSON.stringify(login))

if (login.hasLoginBtn) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set
      s.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }))
    }
    const ins = [...document.querySelectorAll("input")]
    setVal(ins.find((i) => (i.placeholder || "").includes("账号")), "admin")
    setVal(ins.find((i) => (i.placeholder || "").includes("密码")), "123456")
    const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
  await page.goto("http://localhost:5173/#/", { timeout: 60000 })
  await page.waitForTimeout(4000)
}

// hover「品质管理」→ 飞层(card-group = 来料品质 / 制程品质 / 质量单据)
const hovered = await page.evaluate(() => {
  const groups = [...document.querySelectorAll(".nav-group")]
  const g = groups.find((el) => (el.textContent || "").includes("品质管理"))
  if (!g) return { ok: false, navGroups: groups.map((x) => (x.textContent || "").trim()) }
  g.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }))
  return { ok: true }
})
console.log("hover " + JSON.stringify(hovered))
await page.waitForTimeout(1200)

const card = await page.evaluate(() => ({
  hash: location.hash,
  cols: [...document.querySelectorAll(".fly-card .card-group")].map((grp) => ({
    title: (grp.querySelector(".card-group-title")?.textContent || "").trim(),
    items: [...grp.querySelectorAll(".card-item")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()),
  })),
}))
console.log("card " + JSON.stringify(card, null, 2))

try {
  const w = await page.cdp("Browser.getWindowForTarget", {})
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } })
  await page.waitForTimeout(400)
} catch (e) {
  console.log("restore skip: " + e.message)
}
await page.screenshot({ path: "C:/Users/vigna/ego/menu-qctcin-qcdoc-20261208/round-01-fly.png" })
console.log("shot ok")
