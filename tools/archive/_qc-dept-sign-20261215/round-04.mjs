const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => ({
  inputs: [...document.querySelectorAll('input')].map((el, i) => ({ i, type: el.type, placeholder: el.placeholder, value: el.value, cls: el.className })),
  buttons: [...document.querySelectorAll('button')].map((el, i) => ({ i, text: (el.textContent || '').trim(), cls: el.className })),
  selects: [...document.querySelectorAll('.el-select')].map((el, i) => ({ i, text: (el.textContent || '').trim().slice(0, 80), cls: el.className })),
  bodyText: document.body.innerText.slice(0, 600),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-04.png' })
