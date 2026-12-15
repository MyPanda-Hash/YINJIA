const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  sideBtns: [...document.querySelectorAll('.as-side-btn')].map(b => (b.textContent || '').trim()),
  hasSheet: !!document.querySelector('.approval-sheet'),
  body: document.body.innerText.slice(0, 1200),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-22.png' })
