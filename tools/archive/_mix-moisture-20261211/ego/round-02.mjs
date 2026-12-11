// round-02.mjs — 2026-12-11 第 2 轮:用正确的字段名(userName)登录 YJ_TEST,再看「提交本锅」页工艺参数卡
// 证据:paramCardText / paramsInputs(placeholder+value)/ 页面里有没有「物料水分」输入框。
const SPACE_ID = 1
const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = entry && entry.ownership === 'user' ? await claimTaskSpace(SPACE_ID)
  : entry && entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(SPACE_ID)
  : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
console.log({ taskSpaceId: task.spaceId, page: page.label })

await page.goto('http://127.0.0.1:8090/#/login', { timeout: 30000 })
await page.waitForTimeout(1200)

const r = await page.fetch('/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
})
const j = JSON.parse(r.body || '{}')
const data = j.data || j
console.log({ loginStatus: r.status, loginCode: j.code, msg: j.message || j.msg, factory: data?.user?.factory })
if (!data?.token) {
  console.log('login body:', r.body)
  process.exit(1)
}
await page.evaluate(
  ({ token, user }) => {
    localStorage.setItem('mes_token', token)
    localStorage.setItem('mes_user', JSON.stringify(user))
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  },
  { token: data.token, user: data.user },
)

await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-10-0089&line=3', { timeout: 30000 })
await page.waitForTimeout(4000)

const info = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const cards = [...document.querySelectorAll('.mp-card')]
  const paramCard = cards.find((el) => text(el).includes('工艺参数'))
  return {
    url: location.href,
    title: text(document.querySelector('.mp-title')),
    sub: text(document.querySelector('.mp-sub2')),
    err: text(document.querySelector('.mp-err')),
    pageText: text(document.querySelector('.mp')).slice(0, 320),
    hasParamCard: !!paramCard,
    paramCardText: text(paramCard),
    paramsInputs: paramCard
      ? [...paramCard.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, val: i.value, type: i.type }))
      : [],
    bodyHasMoistureInput: !!document.querySelector('input[placeholder*="8.5"]'),
    detailRows: [...document.querySelectorAll('.mp-line')].length,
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
const shot = await page.screenshot({ path: 'C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-02-提交本锅-工艺参数.png' })
console.log({ shot })
