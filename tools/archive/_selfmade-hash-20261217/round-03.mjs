const task = await useTaskSpace('selfmade-hash-20261217-01')
const page = task.page('p1')
await page.click('text="75 × 100 mm"')
await page.fill('.sm-print-dialog input[placeholder="如 25.5"]', '800')
console.log(await page.evaluate(() => {
  const d = document.querySelector('.sm-print-dialog')
  return { weight: d.querySelector('.sm-weight input').value, values: [...d.querySelectorAll('strong')].map(s=>s.textContent),
    warning: d.querySelector('.sm-error')?.textContent, qr: d.querySelector('.sm-code')?.textContent,
    disabled: d.querySelector('button.el-button--primary').disabled }
}))
