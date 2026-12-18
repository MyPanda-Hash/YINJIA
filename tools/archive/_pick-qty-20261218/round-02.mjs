const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
const code = 'input[placeholder="扫物料码或输入物料编码"]'
await page.fill(code, '0@MAT-01@LOT-A@1200000')
await page.press(code, 'Enter')
await page.waitForSelector('.mp-qty input')
console.log(await page.evaluate(() => {
  const inputs = document.querySelectorAll('.mp-qty input')
  return { count: inputs.length, html: inputs[0]?.outerHTML, value: inputs[0]?.value, errors: window.pickTest.errors }
}))
console.log((await page.snapshot({ scope: 'full_page' })).split('扫物料码 · 发料').pop().split('发料明细')[0])
