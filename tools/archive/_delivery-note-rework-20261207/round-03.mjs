const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.waitForTimeout(300)
const info = await page.evaluate(() => {
  const leaves = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === '打印')
  return {
    hash: location.hash,
    text: (document.body.innerText || '').slice(0, 300),
    hits: leaves.slice(0, 6).map((e) => ({ tag: e.tagName, cls: String(e.className), parent: (e.parentElement?.outerHTML || '').slice(0, 260) })),
  }
})
console.log(JSON.stringify(info, null, 1))
