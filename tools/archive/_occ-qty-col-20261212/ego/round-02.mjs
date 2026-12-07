const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

const scan = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder || '', val: i.value, cls: i.className.slice(0, 60) })).slice(0, 20),
    buttons: [...document.querySelectorAll('button')].map((b) => txt(b)).filter(Boolean).slice(0, 40),
    scripts: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /assets\/index-.*\.js/.test(n)),
    pager: txt(document.querySelector('.el-pagination') || {}),
  }
})
console.log(JSON.stringify(scan, null, 2))
