import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import axios from 'axios'
import { createPinia, defineStore, getActivePinia, setActivePinia } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { pickCurrentFactory } from './factory.js'
import * as session from './session.js'
import { installSessionRequests } from './sessionRequest.js'
import { editTarget, ownsEdit } from '../views/productDraft.js'

function load(path, entry, deps) {
  const src = readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '').replaceAll('import.meta.hot', 'undefined')
  return new Function(...Object.keys(deps), src + '\nreturn ' + entry)(...Object.values(deps))
}

function setup(t) {
  const storage = new Map()
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
    setActivePinia(undefined)
  })
  const window = Object.assign(new EventTarget(), { location: {} })
  const document = new EventTarget()
  const calls = []
  const ask = () => new Promise(resolve => calls.push(resolve))
  const request = { get: ask }
  setActivePinia(createPinia())
  const useMenuStore = load('../../stores/menu.js', 'useMenuStore', { defineStore, computed, ref, request })
  const useUserStore = load('../../stores/user.js', 'useUserStore', {
    ...session, defineStore, getActivePinia, pickCurrentFactory, localStorage, window, document,
    apiLogin: payload => payload, apiGetUserInfo: ask, apiGetPerms: ask, useMenuStore,
    useTabsStore: () => ({ closeAll() {} }),
  })
  const user = useUserStore()
  const login = (name = 'amy', factory = 'YJ') => user.login({
    token: 'secret', user: { userName: name, factory, visiblePanels: ['A'], isAdmin: true, viewAllPanels: ['*'] },
  })
  return { user, menu: useMenuStore(), login, calls, storage, document, window }
}

test('同一秒重新登录、切账套、权限变化分别隔离，请求与跨页通知不暴露令牌', async t => {
  const { user, login, storage, calls } = setup(t)
  await login()
  const valid = session.captureSession(user)
  const write = session.captureSession(user, false)
  const oldScope = session.sessionScope(user, 'mes')
  assert.ok(!oldScope.includes('secret') && oldScope.includes('amy'))
  const update = user.permissionsChanged()
  assert.equal(calls.length, 1)
  assert.ok(!storage.get(session.PERMISSIONS_KEY).includes('secret'))
  calls[0]({ ...user.userInfo, isAdmin: false, viewAllPanels: [] })
  await update
  assert.equal(valid(), false)
  assert.equal(write(), true)
  await login()
  assert.notEqual(session.sessionScope(user, 'mes'), oldScope)
  assert.equal(write(), false)
  await login('amy', 'YJ_TEST')
  assert.match(session.sessionScope(user, 'mes'), /YJ_TEST/)
})

test('账号和权限共用请求序号，旧响应与业务错误不覆盖新权限，登出清空权限', async t => {
  const { user, login, calls, storage } = setup(t)
  await login()
  const old = user.fetchUserInfo()
  const fresh = user.fetchPerms()
  calls[1]({ visiblePanels: ['A'], isAdmin: false, viewAllPanels: ['A'], panelPerms: { A: 'view' } })
  await fresh
  calls[0]({ visiblePanels: ['A'], isAdmin: true, viewAllPanels: ['*'] })
  await old
  assert.equal(user.isAdmin, false)
  assert.deepEqual(JSON.parse(storage.get('mes_user')).viewAllPanels, ['A'])
  const failed = user.fetchUserInfo()
  calls[2]({ code: 503, message: 'offline' })
  await assert.rejects(failed, /offline/)
  assert.deepEqual(user.panelPerms, { A: 'view' })
  const late = user.fetchPerms()
  user.logout()
  calls[3]({ visiblePanels: ['*'], isAdmin: true })
  await late
  assert.equal(user.isAdmin, false)
  assert.deepEqual(user.viewAllPanels, [])
  assert.equal(storage.has('mes_user'), false)
})

test('其他标签已换人，旧页不删除新令牌，换人前发出的菜单结果失效', async t => {
  const { user, menu, login, calls, storage, window } = setup(t)
  await login()
  const old = menu.load()
  storage.set('mes_token', 'new token')
  storage.set(session.SESSION_KEY, 'new')
  window.dispatchEvent(Object.assign(new Event('storage'), { key: 'mes_token' }))
  assert.equal(user.token, '')
  assert.equal(window.location.hash, '#/login')
  assert.equal(storage.get('mes_token'), 'new token')
  await login('bob')
  const fresh = menu.load()
  calls[0]({ data: { nodes: [{ id: 'old' }] } })
  await old
  assert.deepEqual(menu.rows, [])
  assert.equal(menu.loading, true)
  calls[1]({ data: { nodes: [{ id: 'new' }] } })
  await fresh
  assert.deepEqual(menu.rows, [{ id: 'new' }])
})

test('仅在前台重新取权限，隐藏期间收到的变更只补一次，权限未变不作废在途请求', async t => {
  const { user, login, calls, document, window } = setup(t)
  await login()
  const stillCurrent = session.captureSession(user)
  document.hidden = true
  window.dispatchEvent(Object.assign(new Event('storage'), { key: session.PERMISSIONS_KEY }))
  assert.equal(calls.length, 0)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  assert.equal(calls.length, 1)
  calls[0]({ ...user.userInfo })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(stillCurrent(), true)
})

test('真实 Axios 拦截器不借另一标签的身份，迟到的成功、401 和 403 不能污染新账号', async t => {
  const { user, login, storage } = setup(t)
  const calls = []
  let redirected = 0
  const client = axios.create({ adapter: config => new Promise((resolve, reject) => {
    calls.push({ config, reply: status => status === 200
      ? resolve({ config, data: { code: 403 } }) : reject({ config, response: { status } }) })
  }) })
  installSessionRequests(client, () => user, () => redirected++)
  for (const path of ['/auth/login', '/base/factory/list', '/locale/list', '/locale/dict']) {
    const result = client.get(path)
    assert.equal(calls[0].config.headers.Authorization, undefined)
    calls.shift().reply(200)
    await result
  }
  await login()
  const old = [200, 401, 403].map(() => client.post('/px/callButton'))
  assert.equal(calls[0].config.headers.Authorization, 'Bearer secret')
  storage.set('mes_token', 'other')
  await assert.rejects(client.post('/px/callButton'), axios.isCancel)
  assert.equal(calls.length, 3)
  await assert.rejects(login('bob'))
  user.logout()
  await login('bob')
  for (const status of [200, 401, 403]) {
    calls.shift().reply(status)
    await assert.rejects(old.shift(), axios.isCancel)
  }
  assert.equal(redirected, 0)
  const forbidden = client.get('/auth/perms')
  calls.shift().reply(200)
  assert.deepEqual(await forbidden, { code: 403 })
  assert.equal(user.account, 'bob')
  const expired = client.get('/auth/perms')
  calls.shift().reply(401)
  await assert.rejects(expired)
  assert.equal(redirected, 1)
  assert.equal(user.token, '')
})

test('切换会话后旧研发编辑租约不能借新令牌续期或在页面离开时释放', async t => {
  const { login, window } = setup(t)
  await login()
  let writes = 0
  const useRdEdit = load('../views/useRdEdit.js', 'useRdEdit', {
    ...session, computed, ref, shallowRef, watch, editTarget, ownsEdit, window,
    onMounted: fn => fn(), onUnmounted: fn => t.after(fn),
    request: { defaults: {}, post() { writes++; return Promise.resolve() } },
    fetch() { writes++; return Promise.resolve() },
  })
  const edit = useRdEdit({
    panelCode: ref('RD_PROD_INFO'), active: ref(true), canEdit: ref(true), saving: ref(false),
    cur: ref({ 编号: 'A', 单据状态: '草稿', __editRevision: 1 }),
  })
  edit.saved('RD_PROD_INFO', 'A', { __editRevision: 1, __editLease: 'lease' })
  assert.equal(edit.headers('RD_PROD_INFO', 'A')['X-Edit-Lease'], 'lease')
  await login('bob')
  await edit.retry()
  assert.deepEqual(edit.headers('RD_PROD_INFO', 'A'), {})
  window.dispatchEvent(new Event('pagehide'))
  assert.equal(writes, 0)
})
