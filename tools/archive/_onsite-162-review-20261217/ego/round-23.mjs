import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
await p.click('.mpd-dialog tbody label.el-checkbox >> nth=0')
const picks=(await p.snapshot()).split('\n').filter(l=>/确定|已选/.test(l)).slice(-5)
console.log(picks)
if(picks.some(t=>t.includes('确定'))){
 await p.click('.mpd-dialog .el-dialog__footer button.el-button--primary')
 await p.waitForSelector('.delivery-fields',{timeout:5000}).catch(()=>{})
 console.log('合单送货单',await p.evaluate(()=>[document.querySelector('.delivery-fields input')?.value,document.querySelector('.delivery-fields')?.innerText,[...document.querySelectorAll('.el-dialog')].filter(e=>e.offsetWidth).map(e=>e.className)]))
}
