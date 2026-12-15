const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const styles = [...document.querySelectorAll('style')].filter((s) => (s.getAttribute('data-vite-dev-id') || '').includes('DocSheet.vue'))
  return styles.map((s) => {
    const css = s.textContent || ''
    const i = css.indexOf('.q-dept-sign')
    return { id: s.getAttribute('data-vite-dev-id'), len: css.length, snippet: i >= 0 ? css.slice(i, i + 500) : 'NOT FOUND', hasInlineFlex: css.includes('.q-dept-sign[data-v') && css.includes('display: inline-flex') }
  })
})
console.log(JSON.stringify(info, null, 2))
