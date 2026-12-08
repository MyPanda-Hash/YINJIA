// round-03:彻底登出(reload)→ 选「YINJIA-MES」(正式库)登录 → 看 品质管理 浮层
const task = await taskSpace("菜单-不合格品处理单(来料)搬进质量单据")
const page = task.page("p1")

await page.goto("http://localhost:5173/#/", { timeout: 60000 })
await page.waitForTimeout(3000)
const keys = await page.evaluate(() => ({ ls: Object.keys(localStorage), ss: Object.keys(sessionStorage) }))
console.log("storage-keys " + JSON.stringify(keys))

await page.evaluate(() => {
  localStorage.clear(); sessionStorage.clear()
  location.hash = "#/login"
})
await page.evaluate(() => location.reload())
await page.waitForTimeout(5000)

const probe = await page.evaluate(() => ({
  hash: location.hash,
  loginBtn: !!([...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"))),
  selects: [...document.querySelectorAll(".el-select")].map((el) => (el.textContent || "").trim()),
  inputs: [...document.querySelectorAll("input")].map((i) => i.placeholder || ""),
}))
console.log("login-probe " + JSON.stringify(probe))

// 打开「登录工厂」下拉:按 label 找表单项里的 select
const openOk = await page.evaluate(() => {
  const items = [...document.querySelectorAll(".el-form-item")]
  const fi = items.find((el) => (el.textContent || "").includes("登录工厂"))
  const sel = fi?.querySelector(".el-select")
  if (!sel) return false
  sel.click()
  return true
})
await page.waitForTimeout(1000)
const opts = await page.evaluate(() => [...document.querySelectorAll(".el-select-dropdown__item")].map((el) => (el.textContent || "").trim()))
console.log("openFactory=" + openOk + " factory-options " + JSON.stringify(opts))

const target = opts.find((t) => t.includes("MES") && !t.includes("测试"))
await page.evaluate((want) => {
  const hit = [...document.querySelectorAll(".el-select-dropdown__item")].find((el) => (el.textContent || "").trim() === want)
  if (hit) hit.click()
}, target)
await page.waitForTimeout(600)
const picked = await page.evaluate(() => {
  const fi = [...document.querySelectorAll(".el-form-item")].find((el) => (el.textContent || "").includes("登录工厂"))
  return (fi?.querySelector(".el-select")?.textContent || "").trim()
})
console.log("factory-picked " + JSON.stringify({ target, picked }))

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
await page.waitForTimeout(8000)

const after = await page.evaluate(() => ({ hash: location.hash, body: document.body.innerText.slice(0, 80) }))
console.log("after-login " + JSON.stringify(after))

await page.goto("http://localhost:5173/#/", { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const g = [...document.querySelectorAll(".nav-group")].find((el) => (el.textContent || "").includes("品质管理"))
  if (g) g.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }))
})
await page.waitForTimeout(1200)

const card = await page.evaluate(() => ({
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
await page.screenshot({ path: "C:/Users/vigna/ego/menu-qctcin-qcdoc-20261208/round-03-prod.png" })
console.log("shot ok")
