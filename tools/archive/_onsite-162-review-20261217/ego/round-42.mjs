import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
const sel='.bsd tbody .el-table__row td:nth-child(17) input'
await p.evaluate(s=>document.querySelector(s).scrollIntoView({block:'nearest',inline:'center',behavior:'instant'}),sel)
const point=await p.evaluate(s=>{let t=document.querySelector(s),r=t.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return [x,y,document.elementFromPoint(x,y)===t,t.disabled,t.readOnly]},sel)
console.log('控件定位',point)
if(point[2]&&!point[3]&&!point[4]){
 await p.mouse.click(point[0],point[1],{label:'核对本次送料数量'})
 if(await p.evaluate(s=>document.activeElement===document.querySelector(s),sel)){
  await p.keyboard.press('Control+a')
  await p.keyboard.type('2')
  await p.keyboard.press('Tab')
  console.log('数量',await p.evaluate(s=>document.querySelector(s).value,sel))
 }
}
await p.snapshot()
await p.fill('.bsd-batch-inp input','CHECK-162')
await p.press('.bsd-batch-inp input','Tab')
console.log('改批次后',await p.evaluate(s=>[document.querySelector('.bsd-batch-inp input').value,[...document.querySelectorAll(s)].map(i=>i.value)],sel))
await shot('batch','.bsd-batch-note')
await p.snapshot()
await p.click('loc=role:button[name="关闭此对话框"]')
await p.waitForSelector('.bsd-batch-inp',{state:'hidden'})
console.log('未提交')
