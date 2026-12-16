const task = await useTaskSpace('sample-wrap-20261217')
const page = task.page('p1')
import { sampleGrid } from './sample-grid.mjs'
import assert from 'node:assert/strict'
const {read,fill,capture,background,requirement,selector} = sampleGrid(task,page)
const initial = await read()
console.log('short', initial)
assert.equal(initial.count, 8)
assert.ok(initial.fields.every(([len]) => len === 0), '请选择空白可编辑明细')

// 只增加本页未保存的空明细，测试结束关闭页面，不提交单据。
await page.snapshot()
await page.click('.as-panel-RD_SAMPLE_EXT .sg-addrow')
await page.waitForFunction(() => document.querySelectorAll('.as-panel-RD_SAMPLE_EXT .sg-td textarea').length === 16)
await page.snapshot()
const last = selector + ' + tr td:nth-child(8) textarea'
await page.fill(last, '工艺说明'.repeat(125))
await page.waitForFunction(target => document.querySelector(target).value.length === 500, last)
const result = await page.evaluate(target => {
  const field = document.querySelector(target)
  const row = field.closest('tr')
  return { first:row.previousElementSibling.offsetHeight, second:row.offsetHeight,
    gap:row.nextElementSibling.getBoundingClientRect().top-row.getBoundingClientRect().bottom,
    characters:field.value.length, height:field.clientHeight, scrollHeight:field.scrollHeight }
},last)
console.log(result)
assert.equal(result.first, initial.height)
assert.ok(result.second > result.first && Math.abs(result.gap) < 1)
assert.equal(result.height, result.scrollHeight)
await page.fill(last, '')
