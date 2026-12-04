const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const s = await page.evaluate(() => {
  const all = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.innerText || '').trim() === '保存')
  return {
    hash: location.hash,
    hasSheet: !!document.querySelector('.approval-sheet'),
    hasSection: !!document.querySelector('.q-section'),
    saveEls: all.map((e) => ({ tag: e.tagName, cls: e.className, parentCls: e.parentElement && e.parentElement.className, rect: (() => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] })() })),
    body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
  }
})
console.log(JSON.stringify(s, null, 2))
