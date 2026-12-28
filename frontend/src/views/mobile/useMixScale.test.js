import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { computed, ref } from 'vue'
import * as scale from '../../business/scaleReading.js'

const src = readFileSync(new URL('./useMixScale.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace('export function useMixScale', 'function useMixScale')
const response = (data = {}) => ({ code: 200, data: {
  deviceCode: 'DZ-001', pointCode: 'W01', valueNum: 1, sampleId: '1', status: 'stable',
  ageMs: 100, unloadedId: null, at: '2026-12-26T11:41:14', ...data,
} })

// 执行实际组合函数。替换定时器和网络，保留 Vue 响应式。手机时钟故意与工厂不同步。
function setup() {
  const hooks = {}
  const requests = []
  const document = {
    hidden: false,
    addEventListener(name, fn) { hooks[name] = fn },
    removeEventListener(name) { delete hooks[name] },
  }
  let now = 0
  const useScale = runInNewContext(src + '\nuseMixScale', {
    ref, computed, ...scale, document, AbortController, tt: x => x,
    performance: { now: () => now },
    Date: { now: () => { throw Error('判稳不能读取手机系统时间') } },
    request: { get(url, options) {
      return new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }))
    } },
    onMounted: fn => { hooks.mount = fn }, onBeforeUnmount: fn => { hooks.close = fn },
    onDeactivated: fn => { hooks.off = fn }, onActivated: fn => { hooks.on = fn },
    watch: () => {}, setInterval: fn => { hooks.tick = fn; return 1 }, clearInterval: () => { delete hooks.tick },
  })
  const ui = useScale(ref(true))
  ui.selectScale('DZ-001')
  hooks.mount()
  async function receive(body, delay = 0) {
    if (!requests.length) hooks.tick()
    now += delay
    const req = requests.shift()
    assert.equal(req.url, '/dc/scale')
    assert.equal(req.options.timeout, 5000)
    if (body instanceof Error) req.reject(body)
    else req.resolve(body)
    await new Promise(resolve => setImmediate(resolve))
  }
  return { ...ui, hooks, document, requests, receive, advance(ms) { now += ms } }
}

test('回放 12/26 两端时钟不同步及 2～3 秒慢请求，稳定重量不反复失效', async () => {
  const ui = setup()
  // 现场第二轮 HTTP 耗时和服务器时间减采样时间。保持正数稳定以单独检查时序。
  const ms = [2290, 2588, 2681, 2832, 2358, 2903, 2514]
  const age = [3, 2, 4, 3, 4, 3, 3]
  for (let i = 0; i < ms.length; i++) {
    if (i > 0) ui.hooks.tick()
    for (let j = 0; j < 2; j++) {
      ui.advance(1000)
      ui.hooks.tick()
      assert.equal(ui.requests.length, 1, '请求尚未结束不能再发')
      assert.equal(ui.scaleOk.value, i > 0)
    }
    await ui.receive(response({ sampleId: String(i + 1), ageMs: age[i] * 1000 }), ms[i] - 2000)
    assert.equal(ui.sample().value, 1)
    ui.advance(3000 - ms[i])
  }
})

test('点击时重新检查 10 秒窗口，不能用重复响应或服务耗时延长老样本有效期', async () => {
  const ui = setup()
  await ui.receive(response({ ageMs: 9000 }), 500)
  assert.equal(ui.scaleOk.value, true)
  ui.advance(501)
  assert.equal(ui.sample(), null)
  assert.equal(ui.scaleVal.value, null)
  assert.match(ui.scaleHint.value, /过期/)
  await ui.receive(response())
  assert.equal(ui.sample(), null)
  await ui.receive(response({ ageMs: 9000, sampleId: '2' }), 1100)
  assert.equal(ui.sample(), null)
  await ui.receive(response({ sampleId: '3' }))
  assert.equal(ui.sample().sampleId, '3')
})

test('仅信任指定秤的稳定正数，旧监控结构、错点位、无身份、无效年龄、异常和移动均不可记', async () => {
  const ui = setup()
  for (const data of [
    { deviceCode: 'DZ-002' }, { pointCode: 'T01' }, { valueNum: 0 }, { valueNum: -1 }, { valueNum: NaN },
    { valueNum: null }, { sampleId: null }, { ageMs: null }, { ageMs: -1 }, { ageMs: 10001 },
    ...['alarm', 'stale', 'negative', 'offline', 'missing', 'normal', 'moving'].map(status => ({ status })),
  ]) {
    await ui.receive(response(data))
    assert.equal(ui.sample(), null)
  }
  assert.match(ui.scaleHint.value, /等待稳定/)
  await ui.receive({ code: 200, data: { points: [{ valueNum: 2, status: 'normal' }] } })
  assert.equal(ui.sample(), null)
})

test('卸秤防重不受漂移、报警、离线及卸秤标识丢失影响，短暂归零也可再记同重', async () => {
  const ui = setup()
  const old = '2026-12-26T11:41:00'
  await ui.receive(response({ unloadedId: old }))
  ui.markUsed(ui.sample())
  for (const data of [
    { sampleId: '2', valueNum: 1.01, unloadedId: old }, { sampleId: '3', valueNum: 2 },
    { status: 'alarm' }, { status: 'negative', valueNum: -0.02 }, { status: 'offline' },
    { sampleId: '4', unloadedId: old },
  ]) {
    await ui.receive(response(data))
    assert.ok(ui.consumed.value)
    assert.equal(ui.sample(), null)
  }
  await ui.receive(response({ sampleId: '5', unloadedId: '2026-12-26T11:41:20' }))
  assert.equal(ui.sample().value, 1)
  ui.markUsed(ui.sample())
  await ui.receive(response({ status: 'zero', valueNum: 0, sampleId: null }))
  assert.equal(ui.scaleVal.value, 0)
  assert.equal(ui.sample(), null)
  await ui.receive(response({ sampleId: '6' }))
  assert.equal(ui.sample().value, 1)
})

test('记入请求返回前已归零并重新放料，不把新读数锁掉', async () => {
  const ui = setup()
  await ui.receive(response())
  const first = ui.sample()
  await ui.receive(response({ status: 'zero', valueNum: 0, sampleId: null }))
  await ui.receive(response({ sampleId: '2' }))
  ui.markUsed(first)
  assert.equal(ui.sample().sampleId, '2')
})

test('网络异常、超时、业务拒绝和服务端错误各有提示，清空旧值并允许后续恢复', async () => {
  const ui = setup()
  for (const [bad, hint] of [
    [new Error('network'), /网络/], [Object.assign(new Error(), { code: 'ECONNABORTED' }), /超时/],
    [{ code: 403 }, /权限/], [{ code: 500 }, /服务异常/],
    [response({ status: 'offline' }), /离线/], [response({ status: 'negative' }), /为负/],
  ]) {
    await ui.receive(response())
    assert.ok(ui.sample())
    await ui.receive(bad)
    assert.equal(ui.sample(), null)
    assert.equal(ui.scaleVal.value, null)
    assert.match(ui.scaleHint.value, hint)
  }
})

test('后台切换与页面停用取消在途请求，迟到响应不能覆盖新结果', async () => {
  const ui = setup()
  const old = ui.requests.shift()
  ui.document.hidden = true
  ui.hooks.visibilitychange()
  assert.equal(old.options.signal.aborted, true)
  ui.document.hidden = false
  ui.hooks.visibilitychange()
  await ui.receive(response({ sampleId: '2' }))
  old.resolve(response())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(ui.sample().sampleId, '2')
  ui.hooks.off()
  assert.equal(ui.sample(), null)
  assert.equal(ui.hooks.tick, undefined)
  ui.hooks.on()
  await ui.receive(response({ sampleId: '3' }))
  assert.equal(ui.sample().sampleId, '3')
  ui.hooks.close()
  assert.equal(ui.hooks.visibilitychange, undefined)
})

test('换秤中止旧请求，忽略迟到或串秤响应，未选时不能取值', async () => {
  const ui = setup()
  const old = ui.requests.shift()
  ui.selectScale('DZ-002')
  assert.equal(old.options.signal.aborted, true)
  assert.equal(ui.requests[0].options.params.deviceCode, 'DZ-002')
  await ui.receive(response())
  assert.equal(ui.sample(), null)
  await ui.receive(response({ deviceCode: 'DZ-002', valueNum: 2 }))
  old.resolve(response())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(ui.sample().value, 2)
  await ui.receive(response({ deviceCode: 'DZ-002', status: 'used' }))
  assert.equal(ui.sample(), null)
  ui.selectScale('')
  assert.equal(ui.hooks.tick, undefined)
  assert.equal(ui.sample(), null)
})
