// 本地 Vite 原组件 + 模拟发料单，屏蔽所有业务接口。默认工作区如已占用，避免干扰其他验证。
const base = 'pick-main-material-20261104'
const name = (await listTaskSpaces()).some(s => s.name === base) ? base + '-qty-20261218' : base
const task = await createTaskSpace(name)
const page = task.page('p1')
await page.cdp('Network.enable')
await page.cdp('Network.setBlockedURLs', { urls: ['*/api/*'] })
await page.goto('http://localhost:5173/@vite/client', { timeout: 20000 })
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
await page.evaluate(async () => {
  if (location.origin !== 'http://localhost:5173') throw Error('需要本地 Vite')
  const viewport = document.createElement('meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width, initial-scale=1'
  document.head.append(viewport)
  document.body.innerHTML = '<div id="app" style="height:100vh;overflow:auto"></div>'
  const deps = async path => [...(await (await fetch(path)).text()).matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(m => m[1])
  const [vue, pinia] = await Promise.all((await deps('/src/main.js')).slice(0, 2).map(url => import(url)))
  const vr = await import((await deps('/src/router/index.js')).find(url => url.includes('vue-router')))
  const [{default: req}, {i18n}, {default: Pick}] = await Promise.all([
    import('/src/core/request.js'), import('/src/i18n/index.js'), import('/src/views/mobile/MobilePickDoc.vue'),
    import('/src/styles/index.css'), import('/src/styles/skins.css')
  ])
  const sample = window.pickTest = { errors: [], scans: 0 }
  const row = { 行号: 1, 编码: 'MAT-01', 名称: '示例原料', 单位: 'g', 仓库: '示例仓', 可用总量: 10249000,
    BOM用量: 1525143, 已提交数量: 500000, 批次: [{批号: 'LOT-A', 仓库: '示例仓', 现存量: 10249000}] }
  const draft = { ...row, 行号: 2, 编码: 'MAT-02', 名称: '暂存原料', 当前数量: 75000, 数量: 75000 }
  req.defaults.adapter = async config => {
    let data
    if (config.url === '/px/mobilePick/doc') {
      data = { id: 321, 工单号: 'DEMO-01', revision: 'v1', 领料类型: '混料', 领料明细: [row, draft], 已领数量合计: 500000 }
    } else if (config.url === '/px/mobilePick/scanMaterial') {
      data = [row, draft].find(r => r.编码 === JSON.parse(config.data).code)
      sample.scans++
    } else {
      sample.errors.push(config.url)
      throw Error(config.url)
    }
    return { config, status: 200, data: { code: 200, data: structuredClone(data) } }
  }
  const path = '/panelx/list/MOBILE_PICK/doc'
  const router = vr.createRouter({ history: vr.createMemoryHistory(), routes: [{ path, component: Pick }] })
  const app = vue.createApp(Pick)
  app.config.errorHandler = e => sample.errors.push(e.message)
  i18n.global.locale.value = 'zh-CN'
  app.use(pinia.createPinia()).use(router).use(i18n)
  await router.replace(path + '?id=321')
  app.mount('#app')
})
await page.waitForSelector('.mp-card input')
console.log(await page.snapshot({scope:'full_page'}))
