// round-04:生产服务器 36.140.66.163:8090 —— 确认「不合格品处理单(来料)」已出现在 质量单据 列末
const task = await taskSpace("菜单-不合格品处理单(来料)搬进质量单据")
const page = task.page("p1")

await page.goto("http://36.140.66.163:8090/#/login", { timeout: 90000 })
await page.waitForTimeout(6000)

const probe = await page.evaluate(() => ({
  hash: location.hash,
  loginBtn: !!([...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("进入系统"))),
  selects: [...document.querySelectorAll(".el-select")].map((el) => (el.textContent || "").trim()),
}))
console.log("probe " + JSON.stringify(probe))

if (probe.loginBtn) {
  // 选中登录工厂(下拉默认可能是空)
  const opened = await page.evaluate(() => {
    const fi = [...document.querySelectorAll(".el-form-item")].find((el) => (el.textContent || "").includes("登录工厂"))
    const sel = fi?.querySelector(".el-select")
    if (!sel) return false
    sel.click()
    return true
  })
  await page.waitForTimeout(900)
  const opts = await page.evaluate(() => [...document.querySelectorAll(".el-select-dropdown__item")].map((el) => (el.textContent || "").trim()))
  console.log("opened=" + opened + " options " + JSON.stringify(opts))
  const target = opts.find((t) => t.includes("MES") && !t.includes("测试"))
  if (target) {
    await page.evaluate((want) => {
      const hit = [...document.querySelectorAll(".el-select-dropdown__item")].find((el) => (el.textContent || "").trim() === want)
      if (hit) hit.click()
    }, target)
    await page.waitForTimeout(600)
  }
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
  await page.waitForTimeout(9000)
}

await page.goto("http://36.140.66.163:8090/#/", { timeout: 90000 })
await page.waitForTimeout(7000)

const hovered = await page.evaluate(() => {
  const g = [...document.querySelectorAll(".nav-group")].find((el) => (el.textContent || "").includes("品质管理"))
  if (!g) return { ok: false, groups: [...document.querySelectorAll(".nav-group")].map((x) => (x.textContent || "").trim()) }
  g.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }))
  return { ok: true }
})
console.log("hover " + JSON.stringify(hovered).slice(0, 400))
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
await page.screenshot({ path: "C:/Users/vigna/ego/menu-qctcin-qcdoc-20261208/round-04-server.png" })
console.log("shot ok")
