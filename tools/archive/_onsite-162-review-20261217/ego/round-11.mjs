import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
await p.click('xpath=//span[normalize-space(.)="生单" and @class="act-name"]/../following-sibling::span[@class="tb-caret"]')
const s=await p.snapshot()
console.log(s.split('\n').filter(x=>x.includes('合单生单')).slice(0,3))
if(s.includes('合单生单')){
 await p.click('text="合单生单"')
 await p.waitForSelector('.mpd-dialog')
 const t=await p.snapshot()
 console.log(t.split('\n').filter(x=>/送货单|加入合单/.test(x)).slice(-7))
 if(t.includes('送货单')){
 await p.click('.mpd-dialog .el-radio-button:has-text("送货单")')
 await p.waitForFunction(()=>!!document.querySelector('.mpd-dialog .el-radio-button.is-active')?.innerText.includes('送货单'),undefined,{timeout:3000}).catch(()=>{})
 console.log((await p.snapshot()).split('\n').filter(x=>/批次|加入合单|选择送货|送货数量|无数据|供货|来源订单/.test(x)).slice(-14))
 }
}
