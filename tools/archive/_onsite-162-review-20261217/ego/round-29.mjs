import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
await p.click('loc=role:button[name="设计"] >> nth=1')
await p.waitForSelector('.slv-bar')
const base=await p.evaluate(()=>[...document.querySelectorAll('.slv-pv th')].map(x=>x.textContent.trim()))
console.log('原列数',base.length,base.includes('40%'))
if(!base.includes('40%')){
 for(const n of [1,2]){
  await p.snapshot({scope:'full_page'})
  await p.click('.slv-bar button:has-text("加一列")')
  await p.waitForSelector('.slv-add')
  await p.snapshot({scope:'full_page'})
  await p.fill('.slv-add input[placeholder="列名（如：氟化钠）"]','40%')
  await p.click('loc=role:button[name="加入"]')
  await p.waitForFunction(n=>n===1?document.querySelector('.slv-pv')?.innerText.includes('40%'):!!document.querySelector('.el-message'),n,{timeout:4500})
  console.log('预览',n,await p.evaluate(()=>[document.querySelectorAll('.slv-pv th').length,document.querySelectorAll('.slv-pv th:last-child')[0]?.innerText,document.querySelector('.el-message')?.innerText]))
  if(n===1)await shot('spike-preview','.slv-pv')
 }
}
console.log((await p.snapshot()).split('\n').filter(l=>/取消|关闭此对话框/.test(l)).slice(-6))
