const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const signs = [...document.querySelectorAll('.q-dept-sign')]
  return {
    count: signs.length,
    html: signs.slice(0, 3).map((e) => e.outerHTML.slice(0, 1200)),
    inputs: signs.slice(0, 3).map((e) => [...e.querySelectorAll('input')].map((i) => ({ v: i.value, ph: i.placeholder, cls: i.className }))),
    subHeads: [...document.querySelectorAll('.q-dept-sub-head')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120)),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-07.png' })
