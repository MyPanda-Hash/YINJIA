import test from 'node:test'
import assert from 'node:assert/strict'
import { reactive, nextTick } from 'vue'
import { useDocLinkCleanup, watchTabTarget } from './watchTabTarget.js'

test('手选不同单据后去掉旧链接的单号，其他参数和后台页签不受影响', () => {
  const route = { path: '/record', query: { docNo: 'A', source: 'trace' } }
  const links = []
  const clear = useDocLinkCleanup(route, { replace: to => links.push(to) })
  clear('A')
  route.path = '/other'
  clear('B')
  assert.deepEqual(links, [])
  route.path = '/record'
  clear('B')
  assert.deepEqual(links, [{ path: '/record', query: { docNo: undefined, source: 'trace' } }])
})

test('制程、混料记录：切回保留手选单据，其他页签的单号不参与定位', async () => {
  const route = reactive({ path: '/record', query: { docNo: 'A' } })
  const loads = []
  let selected
  const stop = watchTabTarget(route, () => route.query.docNo, () => {
    selected = route.query.docNo
    loads.push(selected)
  })
  selected = 'B'
  Object.assign(route, { path: '/other', query: { docNo: 'C' } })
  await nextTick()
  Object.assign(route, { path: '/record', query: { docNo: 'A' } })
  await nextTick()
  assert.equal(selected, 'B')
  route.query = { docNo: 'D' }
  await nextTick()
  assert.deepEqual(loads, ['A', 'D'])
  stop()
})

test('工单物料表：切回同条件不重查，变更筛选、权限或显式刷新才重查', async () => {
  const route = reactive({ path: '/bom', query: { line: 'L1' }, allowed: true })
  const loads = []
  const stop = watchTabTarget(route, () => [route.allowed, { line: route.query.line }], () => {
    loads.push([route.allowed, route.query.line])
  })
  for (const [path, query] of [
    ['/other', { line: 'L2' }], ['/bom', { line: 'L1', extra: 'ignored' }],
    ['/other', { line: 'L3' }], ['/bom', { line: 'L3' }], ['/bom', { line: 'L3', _t: 1 }],
  ]) {
    Object.assign(route, { path, query })
    await nextTick()
  }
  route.allowed = false
  await nextTick()
  assert.deepEqual(loads, [[true, 'L1'], [true, 'L3'], [true, 'L3'], [false, 'L3']])
  stop()
})
