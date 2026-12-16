const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
import {screenshot,openSheet} from './mount.mjs'
await page.click('#rd-verify .rsp-pages .rsp-page-tab:nth-child(3)')
await page.waitForFunction(()=>document.querySelector('#rd-verify').innerText.includes('初始黑水测试'))
for (const media of ['screen','print']) {
  await page.cdp('Emulation.setEmulatedMedia',{media})
  console.log(media,await page.evaluate(()=>[...document.querySelectorAll('#rd-verify .rsp-dt-wrap tr')].filter(e=>e.offsetHeight).map(e=>e.innerText)))
}
await page.cdp('Emulation.setEmulatedMedia',{media:'screen'})
await screenshot(task,page,'spec-middle.png')
console.log(await openSheet(page,'RD_PROD_INFO',{产品名称:'原名称',detail:{items:[{物料名称:'人工物料'}]}}))
const code='xpath=//*[@id="rd-verify"]//td[normalize-space(.)="产品编号"]/following-sibling::td[1]//input'
await page.fill(code,'S022-3')
await page.press(code,'Tab')
await page.waitForFunction(()=>document.querySelector('.el-message-box')?.innerText.includes('覆盖已有'))
console.log((await page.snapshot()).split('\n').filter(t=>/覆盖已有|取消|确定/.test(t)).slice(-6))
