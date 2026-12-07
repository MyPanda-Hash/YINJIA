// round-06:整页 reload 后再看生产服务器菜单(排除"同 hash 不重载导致 store 还拿着旧覆盖行")
const task = await taskSpace("菜单-不合格品处理单(来料)搬进质量单据")
const page = task.page("p1")

await page.goto("http://36.140.66.163:8090/#/", { timeout: 90000 })
await page.waitForTimeout(2000)
await page.evaluate(() => location.reload())
await page.waitForTimeout(8000)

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
await page.screenshot({ path: "C:/Users/vigna/ego/menu-qctcin-qcdoc-20261208/round-06-server-final.png" })
console.log("shot ok")
