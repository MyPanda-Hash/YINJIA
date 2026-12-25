import {page,click,shot,mode,assert,fill,start} from './review.mjs'
await start()
await page.evaluate(()=>window.twoLots=true)
await click('.mp-modes button:last-child')
await click('.op-card:first-child .op-bar button:last-child')
await fill('.op-material input','10')
await click('.op-submit')
await mode('warehouse')
await click('.oi-link')
const locate=async lot=>{
  await fill('.oi-row input', '0@YJ-KG-C12@'+lot+'@20')
  await click('.oi-row:has(input) button:first-of-type')
}
const check=async(warehouse,lot,qty)=>{
  const state=await page.evaluate(()=>({
    selected:[...document.querySelectorAll('label.oib-batch')].filter(row=>row.querySelector('input').checked)
      .map(row=>[row.querySelector('span').textContent.trim().replace('扫到','').trim(),row.lastElementChild.textContent]),
    value:document.querySelector('.oib-row input.el-input__inner').value
  }))
  assert.deepEqual(state, {selected:[[warehouse+' · '+lot,qty]],value:qty})
}
const save='.oib-row:last-child button.el-button--primary'
await locate('PC0001')
await fill('.oib-row input.el-input__inner','3')
await check('WH02','PC0001','3')
await click(save)
await click('.oi-card:has(.oi-summary) button.is-plain')
await check('WH02','PC0001','3')
await fill('.oib-row input.el-input__inner','4')
await check('WH02','PC0001','4')
await click(save)
await locate('PC0000')
await check('WH02','PC0001','4')
await shot('keep-batch',375)
await click('.oib-row .el-button.is-plain')
await check('WH01','PC0000','4')
await click(save)
assert.match(await page.evaluate(()=>document.querySelector('.oi-summary').innerText), /WH01 · PC0000/)
await shot('switch-batch',375)
