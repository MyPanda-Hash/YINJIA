import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
await p.click('loc=role:button[name="关闭此对话框"] >> nth=-1')
await p.waitForSelector('.slv-bar',{state:'hidden'})
await p.snapshot()
await p.click('loc=role:button[name="关闭此对话框"]')
await p.waitForFunction(()=>![...document.querySelectorAll('.el-dialog')].some(e=>e.offsetWidth))
await p.cdp('Network.enable',{})
await p.cdp('Network.setBlockedURLs',{urls:['*/api/px/callButton*']})
await view('panelx/list/RD_PROD_INFO','.rsp-dt-wrap')
await p.waitForFunction(()=>!!document.querySelector('.rs-autogrow textarea'),undefined,{timeout:5200}).catch(()=>{})
console.log('product',await p.evaluate(()=>{
const c=[...document.querySelectorAll('td')].find(t=>t.innerText==='产品编号'&&t.offsetWidth)?.nextElementSibling?.querySelector('input')
return [document.title,c?.value?.length,c?.outerHTML.slice(0,130),document.querySelectorAll('.rs-autogrow textarea').length,document.querySelector('.el-message')?.innerText.slice(0,40),document.querySelectorAll('.rsp-dt-wrap tbody tr').length]
}))
console.log((await p.snapshot({scope:'full_page'})).split('\n').filter(t=>/主要性能描述|带入组装|产品编号/.test(t)).slice(-5))
