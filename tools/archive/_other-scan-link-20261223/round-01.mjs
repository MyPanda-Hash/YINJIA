import {task,page,settle,fill,size,shot,start,assert,click,mode,lang,data} from './review.mjs'

const matches='.other-pick-selector .ops-match'
const direct='.other-pick-selector .ops-direct'
const visible=sel=>page.evaluate(s=>[...document.querySelectorAll(s)].filter(n=>n.offsetHeight).map(n=>n.innerText),sel)
const scan=async code=>{
  if(code){
    await fill('.mo-scanbar input',code)
    await click('.mo-scanbar button:first-of-type')
  }else await click('.mo-scanbar button:last-child')
}
const addDirect=async qty=>{
  await fill('.mo-qty input',qty)
  await page.press('.mo-qty input','Tab')
  await settle()
  await click('.mo-qty .el-button--primary')
}
const submit=async()=>{
  await click('.mo-foot .el-button--primary')
  await page.waitForFunction(()=>!document.querySelector('.el-message'),undefined,{timeout:7000})
}
try{
  await start()
  await scan()
  const rows=await visible(matches)
  assert.equal(rows.length,2)
  assert.match(rows[0],/张三[\s\S]*组装车间[\s\S]*100/)
  assert.match(rows[1],/李四[\s\S]*生产车间[\s\S]*50/)
  assert.deepEqual((await data()).ops,[['lookup','A100']])
  await shot('01-multiple',375)
  await click(matches,1)
  assert.match((await visible('.oi-request'))[0],/李四/)
  assert.match((await visible('.oib'))[0],/扫码批号\s*20261223/)
  assert.equal(await page.evaluate(()=>document.querySelector('.oib-row input').value),'')
  await fill('.oib-row input','4')
  await shot('02-linked-batch',375)
  await click('.oib-row:last-child .el-button--primary')
  await submit()
  assert.deepEqual((await data()).ops.slice(-2),[['issue',2,4],['print','OO-TEST-001']])
  assert.deepEqual((await data()).pending,[100,46,9])
  assert.match((await data()).body,/待发\s*46/)
  await shot('03-partial',375)
  await click('.mo-exit')
  await size(360)
  await scan('0@B200')
  assert.equal((await visible(matches)).length,1)
  assert.match((await visible(matches))[0],/王五[\s\S]*9/)
  assert.equal((await visible('.mo-qty,.oi-request')).length,0)
  await shot('04-single',360)
  await click(direct)
  await addDirect('3')
  await submit()
  assert.deepEqual((await data()).ops.slice(-3),[['lookup','B200'],['direct',3],['print','OO-TEST-002']])
  assert.deepEqual((await data()).pending,[100,46,9])

  await scan('C300')
  assert.equal((await visible('.other-pick-selector')).length,0)
  await addDirect('2')
  const staged=await visible('.mo-line')
  assert.equal(staged.length,1)
  assert.match(staged[0],/C300/)
  await scan()
  await click(matches,0)
  assert.equal((await visible('.mo-line')).length,0)
  await click('.oib-row:last-child .el-button:first-child')
  await click('.mo-exit')
  assert.deepEqual(await visible('.mo-line'),staged)
  await shot('05-restored',360)
  await click('.mo-foot .el-button:first-child')

  await page.evaluate(()=>{window.failLookup=true})
  await scan()
  assert.equal((await visible('.mo-qty,.oi-request')).length,0)
  await click('.other-pick-selector .ops-retry')
  assert.deepEqual((await data()).ops.slice(-2),[['lookup','A100'],['lookup','A100']])
  assert.equal((await visible(matches)).length,2)
  for(const locale of ['en','ja']){
    await lang(locale)
    assert.doesNotMatch((await visible('.other-pick-selector'))[0],/关联申请|直接出库|待发领料申请/)
    await shot('06-'+locale,360)
  }
  await click(direct)
  const before=(await data()).ops
  await lang('zh-CN')
  await mode('return')
  await scan()
  assert.deepEqual((await data()).ops,before)
  assert.equal((await visible('.other-pick-selector')).length,0)
  assert.equal((await visible('.mo-qty')).length,1)
  assert.deepEqual((await data()).errors,[])
  console.log('PASS',before)
}catch(err){
  console.log((await page.snapshot()).slice(-1400),await data())
  throw err
}
