const task = await useTaskSpace('sample-wrap-20261217')
const page = task.page('p1')
import { sampleGrid } from './sample-grid.mjs'
import assert from 'node:assert/strict'
const {read,fill,capture,background,requirement,selector} = sampleGrid(task,page)
const initial = await read()
console.log('short', initial)
assert.equal(initial.count, 8)
assert.ok(initial.fields.every(([len]) => len === 0), '请选择空白可编辑明细')
const zoom = async value => page.evaluate(async value => {
  const paper = document.querySelector('.as-panel-RD_SAMPLE_EXT')
  const prev = paper.style.zoom
  paper.style.zoom = value
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  return prev
}, value)
function checkLayout(result) {
  console.log('layout', result)
  assert.ok(result.height > initial.height && result.contained)
  assert.ok(Math.abs(result.gap) < 1 && Math.abs(result.width - initial.width) <= 1)
  assert.ok(result.fields.every(([, h, scrollH, extraW]) => scrollH <= h && extraW <= 0))
}
const original = await zoom('1')
try {
  await fill(6, background)
  await fill(7, requirement)
  checkLayout(await read())
  await capture('expanded')
  for (const factor of ['0.96','0.75','1.2']) {
    await zoom(factor)
    checkLayout(await read())
  }
  await zoom('0.96')
  await fill(5,'ABC12345'.repeat(16))
  checkLayout(await read())
  await fill(5,'')
  await fill(6,'短内容')
  assert.ok((await read()).height < 210)
  await fill(7,'')
  assert.ok(Math.abs((await read()).height-initial.height) <= 1)
} finally {
  await zoom(original)
  for (const i of [5,6,7]) await fill(i,'')
}
