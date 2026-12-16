const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const hits = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === '保存')
  return {
    hits: hits.map((e) => ({ tag: e.tagName, cls: e.className, parent: e.parentElement?.outerHTML.slice(0, 500) })),
    signValues: [...document.querySelectorAll('.q-dept-sign input')].map(i => i.value),
  }
})
console.log(JSON.stringify(info, null, 2))
