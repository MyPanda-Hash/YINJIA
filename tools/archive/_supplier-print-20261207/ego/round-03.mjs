const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim()
  const all = [...document.querySelectorAll('body *')]
  const printHits = all.filter((el) => {
    const t = (el.textContent || '').trim()
    return (t === '打印' || t.startsWith('打印')) && el.children.length <= 3
  }).slice(0, 10).map((el) => ({ tag: el.tagName, cls: el.className, text: txt(el) }))
  const dateInputs = [...document.querySelectorAll('.dsr-date input')].map((i) => i.value)
  const toolbar = [...document.querySelectorAll('.toolbar, .px-toolbar, .doc-actions, .btn-bar, .p-toolbar')].map((el) => txt(el))
  return {
    dateInputs,
    printHits,
    toolbar,
    toolbarText: txt(document.querySelector('.page-head, .list-top, .px-head')),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-03.png' })
