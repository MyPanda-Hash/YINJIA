// round-07:5173 + 「YINJIA-MES·测试库」—— 验证测试账套(有菜单覆盖快照)也把来料单放进质量单据组末
const task = await taskSpace("菜单-不合格品处理单(来料)搬进质量单据")
const page = task.page("p1")

await page.goto("http://localhost:5173/#/login", { timeout: 60000 })
await page.waitForTimeout(2500)
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); location.hash = "#/login" })
await page.evaluate(() => location.reload())
await page.waitForTimeout(5000)

await page.evaluate(() => {
  const fi = [...document.querySelectorAll(".el-form-item")].find((el) => (el.textContent || "").includes("登录工厂"))
  fi?.querySelector(".el-select")?.click()
})
await page.waitForTimeout(900)
const opts = await page.evaluate(() => [...document.querySelectorAll(".el-select-dropdown__item")].map((el) => (el.textContent || "").trim()))
console.log("options " + JSON.stringify(opts))
const target = opts.find((t) => t.includes("测试"))
await page.evaluate((want) => {
  const hit = [...document.querySelectorAll(".el-select-dropdown__item")].find((el) => (el.textContent || "").trim() === want)
  if (hit) hit.click()
}, target)
await page.waitForTimeout(600)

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

const after = await page.evaluate(() => ({ hash: location.hash, head: document.body.innerText.slice(0, 60) }))
console.log("after-login " + JSON.stringify(after))

await page.goto("http://localhost:5173/#/", { timeout: 60000 })
await page.waitForTimeout(2000)
await page.evaluate(() => location.reload())
await page.waitForTimeout(6000)

await page.evaluate(() => {
  const g = [...document.querySelectorAll(".nav-group")].find((el) => (el.textContent || "").includes("品质管理"))
  if (g) g.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }))
})
await page.waitForTimeout(1500)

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
await page.screenshot({ path: "C:/Users/vigna/ego/menu-qctcin-qcdoc-20261208/round-07-test.png" })
console.log("shot ok")
