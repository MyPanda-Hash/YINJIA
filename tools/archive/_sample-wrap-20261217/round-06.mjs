const task = await useTaskSpace('sample-wrap-20261217')
const page = task.page('p1')
import { sampleGrid } from './sample-grid.mjs'
import assert from 'node:assert/strict'
const {read,fill,capture,background,requirement,selector} = sampleGrid(task,page)
const initial = await read()
console.log('short', initial)
assert.equal(initial.count, 8)
assert.ok(initial.fields.every(([len]) => len === 0), '请选择空白可编辑明细')

try {
  await fill(6, background)
  await fill(7, requirement)
  console.log('long', await read())
  await capture('original')
} finally {
  await fill(6,'')
  await fill(7,'')
}
