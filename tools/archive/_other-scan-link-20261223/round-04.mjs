import { page, start, click, fill, settle, assert, data, shot, size } from './review.mjs'
await start()
await size(360, 720)
const inspect = async (selector) => page.evaluate(s=>[...document.querySelectorAll(s)].filter(n=>n.offsetHeight).map(n=>n.innerText),selector)
const scan=async code=>{
  await fill('.mo-scanbar input',code)
  await page.press('.mo-scanbar input','Enter')
  await settle()
}
const close=()=>click('.other-pick-selector .el-drawer__close-btn')
const matches='.other-pick-selector .ops-match'
// 首次查询挂起后改扫其他物料。最早的回执不能覆盖当前结果。
await page.evaluate(()=>{window.pauseLookup=true})
await scan('0@A100')
await page.waitForFunction(()=>!!window.resumeLookup)
await scan('0@B200')
await page.evaluate(()=>window.resumeLookup())
await settle()
assert.equal((await inspect(matches)).length,1)
assert.match((await inspect(matches))[0],/王五/)
await close()
assert.equal((await inspect('.mo-qty,.oi-request')).length,0)
await page.waitForFunction(()=>document.activeElement===document.querySelector('.mo-scanbar input'),undefined,{timeout:3000})
assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('.mo-scanbar input') && document.activeElement.selectionEnd-document.activeElement.selectionStart===6),true)
// 11 张同料申请，第二页的选择必须使用该页 ID，保留扫码批号。
await page.evaluate(()=>{
  for(let n=4;n<=12;n++){
    const doc=structuredClone(window.docs[0])
    doc.id=n
    doc.申请单号='OQ-TEST-'+n
    doc.申请人='测试人员'+n
    doc.明细[0].id=n+110
    window.docs.push(doc)
  }
})
await scan('A100|20261223|24')
assert.equal((await inspect(matches)).length,10)
await click('.other-pick-selector .ops-content > .ops-row button:last-child')
assert.equal((await inspect(matches)).length,1)
assert.match((await inspect(matches))[0],/测试人员12/)
await shot('07-page-two',360)
await click(matches)
assert.match((await inspect('.oi-request'))[0],/测试人员12/)
assert.match((await inspect('.oib'))[0],/扫码批号\s*20261223/)
await click('.oib-row:last-child .el-button:first-child')
await click('.mo-exit')
// 选择申请手工入口保留，之后扫码仅在单内匹配，不再次弹窗。
const before=(await data()).ops
await click('.mo-select')
await click('.other-pick-selector .ops-item',0)
await scan('0@B200')
assert.match((await data()).body,/该物料不在本单待发明细中/)
await scan('0@A100')
assert.equal((await inspect('.oib')).length,1)
assert.deepEqual((await data()).ops,before)
await click('.oib-row:last-child .el-button:first-child')
await click('.mo-exit')
// 断网提示。未经确认的查询失败不会继续直接扫码。
await page.evaluate(()=>{window.failLookup=true})
await scan('B200')
assert.equal((await inspect('.mo-qty,.oi-request')).length,0)
await shot('08-retry',360)
await click('.other-pick-selector .ops-direct')
assert.match((await inspect('.mo-mat'))[0],/B200/)
assert.deepEqual((await data()).errors,[])
console.log('PASS late response, close, pagination, manual selection, retry prompt', (await data()).ops)
