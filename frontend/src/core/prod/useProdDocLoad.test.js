import test from 'node:test'
import assert from 'node:assert/strict'
import { useProdDocLoad } from './useProdDocLoad.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'

test('挂载与单据号回填共用一个请求，成功后允许刷新', async () => {
  let calls = 0
  const records = []
  const { load, loading, error } = useProdDocLoad(
    async () => ({ code: 200, data: { rows: [++calls] } }),
    ({ rows }) => records.push(rows),
  )
  assert.equal(loading.value, true)
  const first = load()
  assert.equal(first, load())
  await first
  assert.equal(loading.value, false)
  assert.equal(error.value, '')
  assert.deepEqual(records, [[1]])
  await load()
  assert.deepEqual(records, [[1], [2]])
})

test('请求超时不发布空列表，重试成功后才能显示真实空结果', async () => {
  const records = []
  let calls = 0
  const { load, loading, error } = useProdDocLoad(async () => {
    if (++calls === 1) throw Object.assign(new Error(), { code: 'ECONNABORTED' })
    return { code: 200, data: { rows: [] } }
  }, ({ rows }) => records.push(rows))
  await load()
  assert.equal(error.value, '查询超时，请重试')
  assert.equal(loading.value, false)
  assert.deepEqual(records, [])
  const retry = load()
  assert.equal(loading.value, true)
  assert.equal(error.value, '')
  await retry
  assert.equal(loading.value, false)
  assert.deepEqual(records, [[]])
})

test('区分网关超时、权限不足、业务错误与响应格式异常', async () => {
  for (const [fetch, expected] of [
    [() => Promise.reject({ response: { status: 504 } }), '查询超时，请重试'],
    [() => ({ code: 403 }), '无查看该面板的权限'],
    [() => ({ code: 503 }), '加载失败'],
    [() => ({ code: 200, data: null }), '加载失败'],
  ]) {
    const { load, error } = useProdDocLoad(fetch, ({ rows }) => rows)
    await load()
    assert.equal(error.value, expected)
  }
})

test('加载和重试提示有英文与日文词条', () => {
  for (const locale of [en, ja]) {
    for (const key of ['正在加载产品文件列表…', '加载流程进度…', '查询超时，请重试', '加载失败', '重试', '无查看该面板的权限']) {
      assert.ok(locale.biz[key] && locale.biz[key] !== key, key)
    }
  }
})
