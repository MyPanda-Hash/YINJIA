import { page, snap, readState, snapshot, assert } from './common.mjs'

// 列表首次查询无退回。再模拟两次退回，等待前台定时检查。
{
  {
    await page.evaluate(async()=>{await probe.screen('list')})
    await page.waitForFunction(()=>probe.polls.length>0&&document.querySelector('.mp-doc'))
    const state=await readState()
    assert.equal(state.dialog,undefined)
    assert.equal(state.polls[0],0)
    console.log(state)
    await snap('07-no-return')
    await page.evaluate(()=>probe.addReturns(1,2))
    await page.snapshot({scope:'full_page'})
  }
  await page.waitForSelector('.pr-group',{timeout:18000})
  const state=await readState()
  console.log(state)
  assert.ok(state.polls.length>=2)
  assert.match(state.dialog,/发料已退回/)
  assert.match(state.dialog,/PI-DEMO-01/)
  assert.match(state.dialog,/PI-DEMO-02/)
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.pr-group').length),1)
  await snap('08-returns')
  for(const [locale,title] of [['en','Material issue returned'],['ja','払出が差し戻されました']]){
    await page.evaluate(async l=>{await probe.language(l)},locale)
    const text=(await readState()).dialog
    console.log(text)
    assert.ok(text.includes(title))
    assert.doesNotMatch(text,/发料已退回|知道了|查看请领单|本轮已退回/)
    await snap('08-returns-'+locale)
  }
  await page.evaluate(async()=>{await probe.language('zh-CN')})
  await page.snapshot({scope:'full_page'})
}

// 列表直接打开详情，已确认轮次不再显示。
{
  await page.evaluate(()=>document.querySelector('.pr-group button').click())
  await page.waitForFunction(()=>probe.polls.includes(101)&&document.querySelectorAll('.mp-card input').length>0)
  const state=await readState()
  console.log(state)
  assert.equal(state.dialog,undefined)
  assert.equal(state.polls.at(-1),101)
  await snap('09-acknowledged')
  await page.snapshot({scope:'full_page'})
}

// 未保存的扫码输入在第三轮被退回时保持在控件里。
{
  const input=await page.evaluate(()=>[...document.querySelectorAll('.mp-card input')].map(i=>i.outerHTML))
  console.log(input)
  assert.equal(input.length,1)
  await page.evaluate(()=>{
    const field=document.querySelector('.mp-card input')
    field.value='PACK-1'
    field.dispatchEvent(new Event('input',{ bubbles:true }))
  })
  await page.waitForFunction(()=>document.querySelector('.mp-card input').value==='PACK-1')
  await page.evaluate(()=>{
    probe.addReturns(3)
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForSelector('.pr-warning',{timeout:17000})
  const state=await readState()
  assert.match(state.dialog,/PI-DEMO-03/)
  assert.doesNotMatch(state.dialog,/PI-DEMO-0[12]/)
  assert.match(state.dialog,/已保留未写入的内容/)
  console.log(state)
  await snap('10-editing')
  await page.snapshot({scope:'full_page'})
  await page.evaluate(()=>document.querySelector('.el-dialog__footer button').click())
  await page.waitForSelector('.mp-warn')
  const result=await page.evaluate(()=>({
    value:document.querySelector('.mp-card input').value,
    locked:[...document.querySelectorAll('.mp button')].filter(b=>b.disabled).map(b=>b.innerText),
    count:probe.calls.filter(c=>c==='/px/mobilePick/doc').length,
  }))
  console.log(result)
  assert.equal(result.value,'PACK-1')
  assert.equal(result.count,1)
  assert.ok(result.locked.includes('提交本轮发料'))
  await snap('11-protected')
  await page.snapshot({scope:'full_page'})
}

// 清除旧输入自动刷新。手工结单提示、确认后刷新及返回列表去重。
{
  await page.evaluate(()=>{
    const field=document.querySelector('.mp-card input')
    field.value=''
    field.dispatchEvent(new Event('input',{ bubbles:true }))
  })
  await page.waitForFunction(()=>probe.calls.filter(c=>c==='/px/mobilePick/doc').length===2 && !document.querySelector('.mp-warn'))
  await page.evaluate(()=>{
    probe.addReturns(4)
    Object.assign(probe.returned.at(-1),{完成方式:'结单',状态:'已完成'})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForSelector('.pr-group',{timeout:17000})
  assert.match((await readState()).dialog,/仍处于手工结单状态/)
  await snap('12-manual')
  await page.snapshot({scope:'full_page'})
  await page.evaluate(()=>document.querySelector('.el-dialog__footer button').click())
  await page.waitForFunction(()=>probe.calls.filter(c=>c==='/px/mobilePick/doc').length===3)
  await page.evaluate(async()=>{await probe.screen('list')})
  await page.waitForFunction(()=>probe.polls.at(-1)===0 && !!document.querySelector('.mp-doc'))
  const state=await readState()
  console.log(state)
  assert.equal(state.dialog,undefined)
  assert.deepEqual(state.errors,[])
  await page.snapshot({scope:'full_page'})
}
await snapshot()
