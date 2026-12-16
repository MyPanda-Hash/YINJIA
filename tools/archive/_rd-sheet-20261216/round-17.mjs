const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
await page.click('loc=role:button[name="取消"]')
await page.waitForSelector('.el-message-box',{state:'hidden'})
const state=await page.evaluate(()=>({
  name:[...document.querySelectorAll('#rd-verify td')].find(x=>x.innerText==='产品名称'&&x.offsetHeight)?.nextElementSibling.querySelector('input')?.value,
  names:[...document.querySelectorAll('#rd-verify .rsp-dt-wrap textarea')].map(c=>c.value).filter(Boolean)
}))
console.log(state)
if(state.name!=='原名称'||state.names[0]!=='人工物料')throw Error('取消覆盖失败')
await page.close()
