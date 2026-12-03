// 第 10 轮:把「生单」这一组按钮的 DOM 摊开看(找合单生单到底在哪)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const out = await page.evaluate(() => {
  const main = [...document.querySelectorAll('.tb-main')].find((m) => (m.innerText || '').trim().includes('生单'))
  if (!main) return { found: false }
  const group = main.closest('.tb-group')
  return {
    found: true,
    groupHtml: (group?.outerHTML || '').slice(0, 1600),
    allActNames: [...document.querySelectorAll('.act-name')].map((s) => (s.textContent || '').trim()),
  }
})
console.log(JSON.stringify(out, null, 2))
