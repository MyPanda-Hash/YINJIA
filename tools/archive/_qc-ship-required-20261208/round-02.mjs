const task = await taskSpace(32)
const page = task.page('p1')
const dom = await page.evaluate(() => {
  const q = (s) => [...document.querySelectorAll(s)]
  const grid = document.querySelector('.qr-grid')
  return {
    hash: location.hash,
    thead: q('.qr-grid thead th').map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim()),
    headHtml: grid ? grid.querySelector('thead').outerHTML.slice(0, 2500) : '',
    footLabels: q('.qr-foot-table th').map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim()),
    stars: q('.qr-req').map((el) => el.closest('th')?.innerText?.replace(/\s+/g, ' ').trim()),
  }
})
console.log(JSON.stringify(dom, null, 2))
