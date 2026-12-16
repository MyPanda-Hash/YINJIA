const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const all = [...document.querySelectorAll('button, .el-button, [role=button], a, [class*=action], [class*=btn]')]
  const labels = all.map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rail = [...document.querySelectorAll('*')].find((e) => (e.textContent || '').includes('查询单据') && e.children.length < 8)
  return {
    labels: [...new Set(labels)].slice(0, 80),
    railHtml: rail ? rail.outerHTML.slice(0, 3000) : null,
  }
})
console.log(JSON.stringify(info, null, 2))
