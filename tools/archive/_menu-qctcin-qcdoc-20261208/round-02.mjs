// round-02:强制登出 → 选「YINJIA-MES(正式库)」登录 → 看 品质管理 浮层
const task = await taskSpace("菜单-不合格品处理单(来料)搬进质量单据")
const page = task.page("p1")

await page.goto("http://localhost:5173/#/", { timeout: 60000 })
await page.waitForTimeout(2500)
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
await page.goto("http://localhost:5173/#/login", { timeout: 60000 })
await page.waitForTimeout(4000)

const probe = await page.evaluate(() => {
  const sel = document.querySelector(".el-select")
  return {
    hash: location.hash,
    hasSelect: !!sel,
    selectText: (sel?.textContent || "").trim(),
    inputs: [...document.querySelectorAll("input")].map((i) => i.placeholder || ""),
  }
})
console.log("login-probe " + JSON.stringify(probe))

// 打开工厂下拉,选「正式」那一项(名字里不含「测试」)
await page.click(".el-select", { label: "打开登录工厂下拉" })
await page.waitForTimeout(800)
const opts = await page.evaluate(() => [...document.querySelectorAll(".el-select-dropdown__item")].map((el) => (el.textContent || "").trim()))
console.log("factory-options " + JSON.stringify(opts))

const target = opts.find((t) => t.includes("YINJIA-MES") && !t.includes("测试")) || opts[0]
await page.evaluate((want) => {
  const items = [...document.querySelectorAll(".el-select-dropdown__item")]
  const hit = items.find((el) => (el.textContent || "").trim() === want)
  if (hit) hit.click()
}, target)
await page.waitForTimeout(600)
console.log("factory-picked " + target)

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
await page.waitForTimeout(7000)

const state = await page.evaluate(() => ({
  hash: location.hash,
  factoryText: [...document.querySelectorAll(".el-select")].map((el) => (el.textContent || "").trim()).slice(0, 3),
}))
console.log("after-login " + JSON.stringify(state))

await page.goto("http://localhost:5173/#/", { timeout: 60000 })
await page.waitForTimeout(4000)
const hovered = await page.evaluate(() => {
  const groups = [...document.querySelectorAll(".nav-group")]
  const g = groups.find((el) => (el.textContent || "").includes("品质管理"))
  if (!g) return { ok: false }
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
} catch (e) { console.log("restore skip: " + e.message) }
await page.screenshot({ path: "C:/Users/vigna/ego/menu-qctcin-qcdoc-20261208/round-02-prod.png" })
console.log("shot ok")
