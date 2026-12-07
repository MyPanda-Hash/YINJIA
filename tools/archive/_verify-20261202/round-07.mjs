const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => ({
  textareas: [...document.querySelectorAll('textarea')].map(t => ({ ph: t.placeholder, val: t.value, cls: String(t.className).slice(0,60) })),
  noteInput: [...document.querySelectorAll('input,textarea')].filter(e => (e.placeholder||'').includes('补充说明')).map(e => ({ tag: e.tagName, ph: e.placeholder, val: e.value })),
  html: document.querySelector('.q-section')?.parentElement?.outerHTML?.slice(0, 500),
})), null, 2))
