const task = await useTaskSpace('selfmade-hash-20261217-01')
const page = task.page('p1')
await page.click('loc=role:button[name="关闭"]')
await page.waitForSelector('.sm-print-dialog', {state:'hidden'})
await page.fill('input[placeholder="如 261025"]','260#925')
await page.click('loc=role:button[name="打印标识卡"]')
await page.waitForSelector('.sm-print-dialog .sm-error')
await page.fill('.sm-print-dialog input[placeholder="如 25.5"]','800')
console.log(await page.evaluate(() => {
  const d = document.querySelector('.sm-print-dialog')
  return { weight: d.querySelector('.sm-weight input').value, values: [...d.querySelectorAll('strong')].map(s=>s.textContent),
    warning: d.querySelector('.sm-error')?.textContent, qr: d.querySelector('.sm-code')?.textContent,
    disabled: d.querySelector('button.el-button--primary').disabled }
}))
console.log(await page.evaluate(async () => {
  const { i18n, ensureLocalePack } = await import('/src/i18n/index.js')
  const original = i18n.global.locale.value
  const result = {}
  try {
    for (const lang of ['en','ja']) {
      await ensureLocalePack(lang)
      i18n.global.locale.value = lang
      await new Promise(requestAnimationFrame)
      result[lang] = document.querySelector('.sm-print-dialog .sm-error').textContent
    }
  } finally { i18n.global.locale.value = original }
  return result
}))
