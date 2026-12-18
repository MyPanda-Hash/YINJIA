const task = await useTaskSpace('mix-forming-20261218-1237')
const page = task.page('p1')
if (await page.evaluate(()=>[...document.querySelectorAll('.el-dialog')].some(d=>d.getBoundingClientRect().height))) {
  await page.click('loc=role:button[name="关闭此对话框"]')
}
await page.goto("http://127.0.0.1:8091/#/prod/plan/woBomSheet")
await page.waitForFunction(()=>document.querySelector('input[placeholder*="工单"]'),undefined,{timeout:3200}).catch(()=>{})
console.log((await page.snapshot()).split('\n').filter(l=>/混料|textbox|查询|工单物料表/.test(l)).slice(-16))
console.log(await page.evaluate(()=>document.body.innerText.slice(-260)))
