const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const s = [...document.querySelectorAll('style')].find((s) => (s.getAttribute('data-vite-dev-id') || '').includes('DocSheet.vue') && (s.getAttribute('data-vite-dev-id') || '').includes('index=0'))
  const css = s.textContent || ''
  const out = []
  let i = 0
  while ((i = css.indexOf('.q-dept-sign', i)) >= 0) {
    out.push(css.slice(Math.max(0, i - 60), i + 260).replace(/\n/g, ' '))
    i += 10
    if (out.length > 20) break
  }
  return out
})
console.log(JSON.stringify(info, null, 2))
