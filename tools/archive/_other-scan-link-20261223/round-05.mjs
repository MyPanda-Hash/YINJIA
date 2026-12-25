import './round-01.mjs'
import {page, click, start, data, fill, assert, settle, shot} from './review.mjs'
// 重走主流程，再核对已有直接清单时按申请提交后的两份数据各自独立。
await start()
const scan=async raw=>{
  await fill('.mo-scanbar input',raw)
  await page.press('.mo-scanbar input','Enter')
  await settle()
}
await scan('C300')
await fill('.mo-qty input','2')
await page.press('.mo-qty input','Tab')
await settle()
await click('.mo-qty .el-button--primary')
await scan('0@A100@20261223@24')
await click('.other-pick-selector .ops-match',1)
await fill('.oib-row input','4')
await click('.oib-row:last-child .el-button--primary')
assert.match((await data()).body,/已暂存直接出库清单/)
await click('.mo-foot .el-button--primary')
assert.deepEqual((await data()).pending,[100,46,9])
assert.deepEqual((await data()).ops.slice(-2),[['issue',2,4],['print','OO-TEST-001']])
await page.waitForFunction(()=>!document.querySelector('.el-message'),undefined,{timeout:7000})
await shot('09-saved-direct',375)
await click('.mo-exit')
assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.mo-line')].map(n=>n.innerText.includes('C300'))),[true])
assert.deepEqual((await data()).errors,[])
console.log('PASS full flow & restored direct lines after issue')
