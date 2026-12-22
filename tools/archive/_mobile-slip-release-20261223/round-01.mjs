// In a new ego space, render Vite's real mobile routes with in-memory YJ_TEST fixtures.
// Every business request stays in this page. Network blocking is a second guard.
const task = await createTaskSpace('mobile-slip-release-20261223-0051')
const page = task.page('p1')
await page.cdp('Network.enable', {})
await page.cdp('Network.setBlockedURLs', { urls: ['*/api/*'] })
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 410, height: 880, deviceScaleFactor: 1, mobile: true })

function mockTestLedger() {
  if (location.origin !== 'http://localhost:5173') return
  const factory = {code: 'YJ_TEST', name: 'YINJIA-MES·测试库（模拟）'}
  const visiblePanels = ['MOBILE_OTHER_PICK', 'MOBILE_OTHER_RET']
  const pagePerms = Object.fromEntries(visiblePanels.map(k => [k, 'view,query,add']))
  const user = {userName:'demo', realName:'测试员', factory:factory.code, isAdmin:false,
    visiblePanels, pagePerms, panelPerms:pagePerms}
  const store = new Map([['mes_user', JSON.stringify(user)], ['mes_factory', JSON.stringify(factory)],
    ['mes_token', 'in-memory-mock'], ['mes_locale', 'zh-CN'], ['mes_mobile_mode', '1']])
  // Shadow storage only for the lifetime of this page, without touching the browser's session.
  Object.defineProperty(window,'localStorage',{ value: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key), key: idx => [...store.keys()][idx] ?? null,
    get length() { return store.size }
  }})
  const material = {存货编码:'TEST-001', 存货名称:'模拟物料', 规格型号:'S', 批号:'TEST-B1',
    仓库编码:'TEST-W1', 仓库:'模拟仓库', 计量单位:'件', 现存量:12, 结存单价:1}
  const dept = { id:1, 名称:'测试部门' }
  const audit = window.slipMock = { factory:factory.code, calls:[], prints:0, replies:[] }
  function answer(path, body, headers) {
    let data = []
    switch (path) {
      case '/api/auth/userinfo':
      case '/api/auth/perms': data = user; break
      case '/api/base/factory/list': data = [factory]; break
      case '/api/px/mobilePick/depts': data = [dept]; break
      case '/api/px/mobilePick/myDept': data = dept; break
      case '/api/px/queryFormDataList':
        if (body.panelCode === 'STOCK_PICK' && body.condition?._itemCode === material.存货编码)
          data = {list:[material], totalSize:1}
        else if (body.panelCode === 'WH')
          data = {list:[{detail:{wh:[{仓库编码:material.仓库编码, 仓库名称:material.仓库}]}}],totalSize:1}
        break
      case '/api/px/slip/list': data = {list:[]}; break
      case '/api/px/callButton':
        audit.calls.push({ panel:body.panelCode, page:headers['x-mobile-page'], action:body.buttonName })
        return audit.replies.shift() ?? { code:403, message:'模拟拒绝：无提交权限', data:null }
      default: if (/print|slip\/rows/i.test(path)) audit.prints++
    }
    return {code:200, data}
  }
  class FixtureXHR extends EventTarget {
    onloadend = null
    headers = {}
    upload = new EventTarget()
    open(method, url) { this.path = new URL(url, location.href).pathname }
    setRequestHeader(k,v) { this.headers[k.toLowerCase()] = v }
    getAllResponseHeaders() { return 'content-type: application/json' }
    abort() {}
    send(body) {
      const result = answer(this.path, body ? JSON.parse(body) : {}, this.headers)
      this.readyState = 4
      this.status = 200
      this.statusText = 'OK'
      this.responseText = JSON.stringify(result)
      queueMicrotask(() => this.onloadend?.())
    }
  }
  Object.defineProperty(window, 'XMLHttpRequest', {value: FixtureXHR})
  window.fetch = async () => Response.json({code:200, data:[]})
  navigator.sendBeacon = () => false
}
await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: '(' + mockTestLedger.toString() + ')()' })
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_OTHER_PICK', {timeout:30000})
await page.waitForFunction(() => window.slipMock?.factory === 'YJ_TEST'
  && document.querySelectorAll('.mo-scan .mo-scanbar input').length === 1, undefined, {timeout:25000})
console.log(await page.snapshot())
