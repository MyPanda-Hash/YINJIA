import { page, snap, readState, snapshot, assert } from './common.mjs'
{
  await page.evaluate(()=>[...document.querySelectorAll('.mp-grp-head')].find(r=>r.innerText.includes('已开单')).click())
  await page.waitForFunction(()=>document.querySelectorAll('.pr-state').length===2)
  console.log(await readState())
  await snap('01-open')
  await page.snapshot({scope:'full_page'})
}
{
  await page.evaluate(()=>document.querySelector('.pr-state button').click())
  await page.waitForSelector('.pr-confirm',{timeout:3000})
  console.log(await readState())
  await snap('02-stop-line')
  await page.snapshot({scope:'full_page'})
}
{
  assert.equal(await page.evaluate(()=>document.querySelector('.pr-confirm input[type=checkbox]').checked),false)
  await page.evaluate(()=>document.querySelector('.pr-actions button.el-button--primary').click())
  await page.waitForFunction(()=>probe.changes.length===1 && !document.querySelector('.pr-confirm'))
  const state = await readState()
  console.log(state)
  assert.deepEqual(state.changes,[{woNo:'DEMO-002',line:1,停止:true,整单:false,请领版本:'v0'}])
  assert.match(state.rows[0][0], /领料完成.*1\/2/)
  assert.match(state.rows[1][0], /请领中/)
  assert.deepEqual(state.rows.map(r=>r[1]), [false,true])
  await snap('03-stopped-line')
  await page.snapshot({scope:'full_page'})
}
{
  await page.evaluate(()=>document.querySelector('.pr-state button').click())
  await page.waitForSelector('.pr-confirm')
  await snap('04-resume-line')
  await page.snapshot({scope:'full_page'})
  assert.match((await readState()).dialog,/恢复后，本行可以再次提交/)
  await page.evaluate(()=>document.querySelector('.pr-actions button.el-button--primary').click())
  await page.waitForFunction(()=>probe.changes.length===2 && !document.querySelector('.pr-confirm'))
  const state = await readState()
  console.log(state)
  assert.deepEqual(state.changes[1],{woNo:'DEMO-002',line:1,停止:false,整单:false,请领版本:'v1'})
  assert.deepEqual(state.rows.map(r=>r[1]), [true,true])
  await page.snapshot({scope:'full_page'})
  await page.evaluate(()=>document.querySelector('.pr-state button').click())
  await page.waitForSelector('.pr-confirm')
  await page.snapshot({scope:'full_page'})
  await page.evaluate(()=>document.querySelector('.pr-confirm input[type=checkbox]').click())
  await page.waitForFunction(()=>document.querySelector('.pr-confirm input[type=checkbox]').checked)
  assert.match((await readState()).dialog,/整张工单将停止/)
  await snap('05-stop-all')
  await page.snapshot({scope:'full_page'})
}
{
  for (const [locale,expected] of [['en','End for all lines'],['ja','全行の依頼を終了']]) {
    await page.evaluate(async l=>{ await probe.language(l) },locale)
    const text=(await readState()).dialog
    console.log(locale,text)
    assert.ok(text.includes(expected))
    assert.doesNotMatch(text,/结束请领|停止新增|仍由仓库发料/)
    await snap('05-stop-all-'+locale)
  }
  await page.evaluate(async ()=>{await probe.language('zh-CN')})
  await page.snapshot({scope:'full_page'})
  await page.evaluate(()=>document.querySelector('.pr-actions button.el-button--primary').click())
  await page.waitForFunction(()=>probe.changes.length===3 && !document.querySelector('.pr-confirm'))
  const state = await readState()
  console.log(state)
  assert.deepEqual(state.changes[2],{woNo:'DEMO-002',line:1,停止:true,整单:true,请领版本:'v2'})
  assert.deepEqual(state.rows.map(r=>r[1]), [false,false])
  assert.match(state.rows[0][0], /领料完成.*1\/2/)
  assert.match(state.rows[1][0], /待仓库处理.*1\/2/)
  await snap('06-warehouse-pending')
}
await snapshot()
