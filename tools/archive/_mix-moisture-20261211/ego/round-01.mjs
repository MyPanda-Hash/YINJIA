// round-01.mjs — 2026-12-11 物料水分搬到称重提交:第 1 轮 = 登录测试账套 + 看「提交本锅」页的工艺参数卡
// 目标:① 确认工艺参数卡只剩 开始/结束时间 + 转速(物料水分必须消失);② 打印卡片里所有 input 的 placeholder/value 作为证据。
const SPACE_ID = null
const entry = SPACE_ID === null ? undefined : (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = !entry ? await taskSpace('mix-moisture-weigh-20261211') : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
console.log({ taskSpaceId: task.spaceId, page: page.label })

await page.goto('http://127.0.0.1:8090/#/login', { timeout: 30000 })
await page.waitForTimeout(1500)

// 以 admin 登录「测试账套 YJ_TEST」(HSDZ_MES_TEST),把会话写进 localStorage,再进业务页
const r = await page.fetch('/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: '123456', factory: 'YJ_TEST' }),
})
const j = JSON.parse(r.body || '{}')
const data = j.data || j
console.log({ loginStatus: r.status, loginCode: j.code, factory: data?.user?.factory })
await page.evaluate(
  ({ token, user }) => {
    localStorage.setItem('mes_token', token)
    localStorage.setItem('mes_user', JSON.stringify(user))
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  },
  { token: data.token, user: data.user },
)

// 工单 GD-2026-10-0089 第 3 行有混料清单(测试库里它的混料单 PL2610210002 就是这一行提交的)
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-10-0089&line=3', { timeout: 30000 })
await page.waitForTimeout(3500)

const info = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const cards = [...document.querySelectorAll('.mp-card')]
  const paramCard = cards.find((el) => text(el).includes('工艺参数'))
  return {
    url: location.href,
    title: text(document.querySelector('.mp-title')),
    sub: text(document.querySelector('.mp-sub2')),
    err: text(document.querySelector('.mp-err')),
    hasParamCard: !!paramCard,
    paramCardText: text(paramCard),
    paramsInputs: paramCard
      ? [...paramCard.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, val: i.value, type: i.type }))
      : [],
    bodyHasMoistureInput: !!document.querySelector('input[placeholder*="8.5"]'),
  }
})
console.log(JSON.stringify(info, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
const shot = await page.screenshot({ path: 'C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-01-提交本锅-工艺参数.png' })
console.log({ shot })
