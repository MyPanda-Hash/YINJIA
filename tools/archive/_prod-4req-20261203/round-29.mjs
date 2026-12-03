const task = await taskSpace("yinjia-4req-20261203")
const page = task.page("p1")
await page.waitForTimeout(500)
const info = await page.evaluate(() => {
  const heads = [...document.querySelectorAll(".el-table__header th")].map((x) => (x.innerText || "").replace(/\s+/g," ").trim())
  const idx = heads.findIndex((h) => h.startsWith("产品名称"))
  const rows = [...document.querySelectorAll(".el-table__body tr")].slice(0, 3).map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.innerText || "").trim()))
  return { idx, values: rows.map((r) => r[idx]), code: rows.map((r) => r[heads.findIndex((h)=>h.startsWith("产品编码"))]) }
})
console.log(JSON.stringify(info))
