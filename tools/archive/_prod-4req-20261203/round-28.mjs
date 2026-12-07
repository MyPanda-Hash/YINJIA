const task = await taskSpace("yinjia-4req-20261203")
const page = task.page("p1")
await page.goto("http://localhost:5173/#/panelx/list/WO_REPORT_LIST", { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(7000)
const info = await page.evaluate(() => {
  const heads = [...document.querySelectorAll(".el-table__header th")].map((x) => (x.innerText || "").replace(/\s+/g," ").trim())
  const idx = heads.indexOf("产品名称")
  const rows = [...document.querySelectorAll(".el-table__body tr")].slice(0, 2).map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.innerText || "").trim()))
  return { heads, idx, sample: idx >= 0 ? rows.map((r) => r[idx]) : null }
})
console.log(JSON.stringify(info, null, 2))
