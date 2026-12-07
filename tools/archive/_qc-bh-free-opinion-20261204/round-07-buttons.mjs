const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const btns = await page.evaluate(() => [...document.querySelectorAll('button')].map((b, i) => ({ i, t: (b.innerText || '').replace(/\s+/g, ' ').trim(), cls: b.className.slice(0, 60), vis: !!(b.offsetWidth || b.offsetHeight) })))
console.log(JSON.stringify(btns.filter((b) => b.vis).map((b) => b.i + ':' + b.t), null, 0))
