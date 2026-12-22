const name = 'pick-main-material-20261104-batch-availability-20261218'
const task = await useTaskSpace(name)
const page = task.page('p1')

const {default:assert}=await import('node:assert/strict')
const state=async()=>page.evaluate(()=>({
  rows:[...document.querySelectorAll('.bsd-printed tr.el-table__row')].map(r=>{
    const box=r.querySelector('input[type=checkbox]')
    const qty=r.querySelector('input.el-input__inner')
    const cell=r.querySelector('.bsd-key')
    return {cls:r.className,batch:cell?.innerText,checked:box?.checked,locked:box?.disabled,qty:qty?.value,readonly:qty?.disabled,color:getComputedStyle(cell).color,background:getComputedStyle(r.cells[2]).backgroundColor}
  }),
  headers:[...document.querySelectorAll('.bsd .el-table__header')].map(h=>h.innerText.trim().split(/\s+/).slice(0,2)),
  count:document.querySelector('.bsd-count')?.innerText,
  badges:[...document.querySelectorAll('.bsd .el-table__body .el-tag, .bsd-status')].length,
  errors:window.demo.errors
}))
await page.click('.bsd-group-toggle')
await page.waitForFunction(()=>document.querySelectorAll('.bsd-printed tr.el-table__row').length===3)
assert.match((await state()).count,/1 行.*1476/)
await page.click('.bsd-group-toggle')
await page.waitForSelector('.bsd-printed tr.bsd-selected')
assert.equal((await state()).rows[2].checked,true)
for (const lang of ['en','ja','zh-CN']) {
  const {msg,count}=await page.evaluate(async l=>{
    await window.demo.locale(l)
    await new Promise(resolve=>requestAnimationFrame(resolve))
    return {msg:document.querySelector('.bsd-foot .bsd-tip').innerText.split(' · ').at(-1),count:document.querySelector('.bsd-count').innerText}
  },lang)
  console.log(lang,msg,count)
  if (lang !== 'zh-CN') assert.doesNotMatch(msg,/勾选后可填写本次送料数量/)
  assert.match(count,/1476/)
}
await page.click('.bsd-printed tr.bsd-selected .el-checkbox')
await page.waitForFunction(()=>document.querySelector('.bsd-count').innerText.includes('0 行'))
const s=await state()
console.log(s.count,s.rows[2],s.errors)
assert.equal(s.rows[2].readonly,true)
assert.equal(s.rows[2].checked,false)
assert.deepEqual(s.errors,[])
assert.equal(await page.evaluate(()=>window.demo.requests.length),0)
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('批次明细') || l.includes('已选')))
