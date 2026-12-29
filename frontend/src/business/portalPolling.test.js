import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'
import { notifyPortalRefresh, subscribePortalRefresh } from './portalRefresh.js'
import { rangeQuery } from '../core/dashboard/dateRange.js'
import { unwrapStrict } from '../core/panel-engine.js'

// 执行实际调度器、接口、会话校验与两个组合函数。只替换网络、时间和组件外壳。
const source = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const scripts = ['../core/auth/session.js', './api.js', './usePortalPolling.js',
  '../layout/useNoticeFeed.js', '../views/dashboard/useDashboardStats.js']
  .map(file => source(file).replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n')
const flush = () => new Promise(resolve => setImmediate(resolve))
const badge = msg => ({ msg, todo: 2, dev: 3, alarm: 4 })
const stats = n => ({ todos: [], kpis: { moTotal: n } })
const day = d => ({ from: '2026-12-' + d, to: '2026-12-30' })

function setup(t, dashboard = false) {
  const hooks = { mount: [], start: [], stop: [], dispose: [] }
  const fire = event => hooks[event].forEach(fn => fn())
  const window = new EventTarget()
  const document = new EventTarget()
  const user = reactive({ token: 'A', sessionGeneration: 'one', permissionVersion: 0 })
  const stored = { mes_token: 'A', mes_login_generation: 'one' }
  const calls = []
  const timers = new Map()
  const range = ref(day(10)), mod = ref('overview')
  let now = 1_000_000
  const send = (path, options) => new Promise(resolve => calls.push({ path, options, resolve }))
  const app = runInNewContext(scripts + '\n;({ useNoticeFeed, useDashboardStats })', {
    ref, reactive, computed, watch, AbortController, rangeQuery, unwrapStrict, document, window,
    notifyPortalRefresh, subscribePortalRefresh, localStorage: { getItem: key => stored[key] },
    Date: class extends Date { static now() { return now } },
    setTimeout(fn, delay) { timers.set(fn, now + delay); return fn },
    clearTimeout(fn) { timers.delete(fn) },
    request: { get: send, post: send },
    onMounted: fn => hooks.mount.push(fn), onActivated: fn => hooks.start.push(fn),
    onDeactivated: fn => hooks.stop.push(fn), onBeforeUnmount: fn => hooks.dispose.push(fn),
  })
  const scope = effectScope()
  const events = []
  const ui = scope.run(() => dashboard
    ? app.useDashboardStats(user, range, mod, () => events.push('closed'))
    : app.useNoticeFeed(user, {
      mapMsg: row => row, mapTask: row => row,
      close: () => events.push('closed'), failure: () => events.push('failure'), success: () => events.push('success'),
    }))
  const hide = hidden => { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')) }
  const advance = ms => {
    now += ms
    for (const [fn, due] of [...timers]) if (due <= now) { timers.delete(fn); fn() }
  }
  const reply = async (i, data, code = 200) => { calls[i].resolve({ data, code }); await flush() }
  t.after(() => { fire('dispose'); scope.stop(); assert.equal(timers.size, 0) })
  fire('mount')
  fire('start')
  return { ui, user, calls, events, stored, range, mod, advance, hide, reply, fire, timers }
}

test('门户与首页可编译并接入轮询组件，旧定时拉取已移除', () => {
  for (const file of ['../layout/NoticeCenter.vue', '../views/dashboard/index.vue']) {
    const { descriptor } = parse(source(file))
    compileScript(descriptor, { id: file, inlineTemplate: true })
    assert.doesNotMatch(descriptor.scriptSetup.content, /refreshTimer/)
    assert.match(descriptor.scriptSetup.content, /use(NoticeFeed|DashboardStats)\(user,/)
  }
})

test('隐藏不刷，未到期不补，过期及多次变更只补一轮，读请求不叠加', async t => {
  const { ui, calls, advance, hide, reply } = setup(t)
  assert.equal(calls.length, 1)
  await reply(0, badge(105))
  hide(true)
  advance(59_999)
  hide(false)
  assert.equal(calls.length, 1)
  advance(1)
  advance(900_000)
  assert.equal(calls.length, 2)
  await reply(1, badge(3))
  hide(true)
  advance(900_000)
  notifyPortalRefresh()
  notifyPortalRefresh()
  assert.equal(calls.length, 2)
  hide(false)
  notifyPortalRefresh()
  notifyPortalRefresh()
  assert.equal(calls.length, 3)
  await reply(2, badge(4))
  assert.equal(ui.badge.value.msg, 3)
  assert.equal(calls.length, 4)
  await reply(3, badge(2))
  assert.equal(ui.badge.value.msg, 2)
})

test('角标业务错误不当零，自动退避，手动重试可打断等待', async t => {
  const { ui, calls, advance, reply } = setup(t)
  await reply(0, badge(7))
  advance(60_000)
  await reply(1, badge(0), 500)
  assert.equal(ui.failed.value, true)
  assert.equal(ui.badge.value.msg, 7)
  advance(100_000)
  assert.equal(calls.length, 2)
  ui.retry()
  await reply(2, badge(5))
  assert.equal(ui.failed.value, false)
  assert.equal(ui.badge.value.msg, 5)
})

test('明确无权不能继续展示此前的首页与待办', async t => {
  const { ui, reply, events } = setup(t, true)
  await reply(0, { kpis: { moTotal: 18 }, todos: [{ docNo: 'A' }] })
  ui.load()
  await reply(1, {}, 403)
  assert.equal(ui.denied.value, true)
  assert.equal(ui.stats.value.todos, undefined)
  assert.equal(ui.stats.value.kpis.moTotal, undefined)
  assert.deepEqual(events, ['closed'])
  ui.load()
  await reply(2, stats(20))
  assert.equal(ui.denied.value, false)
  assert.equal(ui.stats.value.kpis.moTotal, 20)
})

test('已读成功才改，旧角标和列表晚到不覆盖，失败保留原列表', async t => {
  const { ui, calls, events, reply } = setup(t)
  await reply(0, badge(123))
  ui.visible.value = 'msg'
  ui.load('msg')
  const row = { rawId: 42, read: false }
  await reply(1, [row])
  assert.equal(ui.badge.value.msg, 123)
  ui.markRead(row)
  await reply(2, { unread: 0 }, 403)
  assert.equal(ui.listMap.msg[0].read, false)
  assert.equal(events[0], 'failure')
  ui.retry()
  assert.equal(calls[3].path, '/portal/message/list')
  ui.visible.value = null
  ui.markRead(row)
  assert.equal(ui.listMap.msg[0].read, false)
  await reply(5, { unread: 122 })
  assert.equal(ui.listMap.msg[0].read, true)
  await reply(3, [{ rawId: 42, read: false }])
  await reply(4, badge(123))
  assert.equal(ui.listMap.msg[0].read, true)
  assert.equal(ui.badge.value.msg, 122)
  await reply(6, badge(122))
  ui.load('msg')
  await reply(7, [], 500)
  assert.equal(ui.listMap.msg.length, 1)
  assert.equal(ui.errors.msg, true)
})

test('权限变化清空个人数据并丢弃旧响应，切换登录代次后不沿用原角标', async t => {
  const { ui, user, calls, events, stored, reply } = setup(t)
  await reply(0, badge(2))
  ui.retry()
  user.permissionVersion++
  await nextTick()
  assert.equal(calls[1].options.signal.aborted, true)
  assert.equal(ui.badge.value.msg, undefined)
  await reply(1, badge(80))
  await reply(2, badge(7))
  assert.equal(ui.badge.value.msg, 7)
  ui.markRead()
  stored.mes_login_generation = user.sessionGeneration = 'two'
  await nextTick()
  await reply(3, { unread: 0 })
  assert.equal(ui.badge.value.msg, undefined)
  assert.deepEqual(events, ['closed', 'closed'])
})

test('首页 KeepAlive 暂停，消息已读不重查首页，审批补刷，失败保留同区间结果', async t => {
  const { ui, calls, advance, fire, reply } = setup(t, true)
  await reply(0, stats(10))
  notifyPortalRefresh('message')
  advance(299_999)
  assert.equal(calls.length, 1)
  fire('stop')
  advance(600_000)
  notifyPortalRefresh('approval')
  assert.equal(calls.length, 1)
  fire('start')
  assert.equal(calls.length, 2)
  await reply(1, stats(3), 500)
  assert.equal(ui.loadError.value, true)
  assert.equal(ui.stats.value.kpis.moTotal, 10)
  notifyPortalRefresh()
  await reply(2, stats(5))
  assert.equal(ui.stats.value.kpis.moTotal, 5)
  advance(300_000)
  assert.equal(calls.length, 4)
})

test('首页快速切日期，统计和研发只补最后一区间，旧值不能错配新日期', async t => {
  const { ui, calls, range, mod, reply } = setup(t, true)
  mod.value = 'rd'
  await nextTick()
  range.value = day(11)
  range.value = day(15)
  await nextTick()
  assert.equal(calls.length, 2)
  await reply(0, stats(11))
  await reply(1, { panels: ['A'], modifyRequests: [] })
  assert.equal(ui.stats.value.kpis.moTotal, undefined)
  assert.equal(ui.rdData.value.panels.length, 0)
  assert.equal(calls.length, 4)
  for (const c of calls.slice(2)) assert.equal(c.options.params.from, '2026-12-15')
  await reply(2, stats(15))
  await reply(3, { panels: ['B'], modifyRequests: [] })
  assert.equal(ui.stats.value.kpis.moTotal, 15)
  assert.equal(ui.rdData.value.panels[0], 'B')
})
