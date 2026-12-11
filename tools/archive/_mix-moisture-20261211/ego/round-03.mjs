// round-03.mjs — 2026-12-11 第 3 轮:登录后**整页 reload**(单纯改 hash 不会重载 SPA,守卫会继续把人送回 login),
// 再进「提交本锅」页看工艺参数卡(应只剩 开始/结束时间 + 转速,物料水分必须消失)。
const SPACE_ID = 1
const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = entry && entry.ownership === 'user' ? await claimTaskSpace(SPACE_ID)
  : entry && entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(SPACE_ID)
  : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
console.log({ taskSpaceId: task.spaceId, page: page.label })

// 复用上一轮已经写进 localStorage 的 YJ_TEST 会话;没有就重新登录一次
const hasToken = await page.evaluate(() => !!localStorage.getItem('mes_token'))
if (!hasToken) {
  const r = await page.fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const j = JSON.parse(r.body || '{}')
  const data = j.data || j
  await page.evaluate(
    ({ token, user }) => {
      localStorage.setItem('mes_token', token)
      localStorage.setItem('mes_user', JSON.stringify(user))
      localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
    },
    { token: data.token, user: data.user },
  )
}
console.log({ tokenBefore: hasToken })

// 整页重载,让 pinia/user store 从 localStorage 重新初始化
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-10-0089&line=3', { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(5000)

const info = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const cards = [...document.querySelectorAll('.mp-card')]
  const paramCard = cards.find((el) => text(el).includes('工艺参数'))
  return {
    url: location.href,
    title: text(document.querySelector('.mp-title')),
    sub: text(document.querySelector('.mp-sub2')),
    err: text(document.querySelector('.mp-err')),
    ok: text(document.querySelector('.mp-ok')),
    cardHeads: cards.map((c) => text(c.querySelector('.mp-sec')).slice(0, 40)),
    hasParamCard: !!paramCard,
    paramCardText: text(paramCard),
    paramsInputs: paramCard
      ? [...paramCard.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, val: i.value, type: i.type }))
      : [],
    moistureInput: (() => {
      const i = [...document.querySelectorAll('input')].find((x) => (x.placeholder || '').includes('8.5'))
      return i ? { ph: i.placeholder, val: i.value } : null
    })(),
    detailRows: document.querySelectorAll('.mp-line').length,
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
const shot = await page.screenshot({ path: 'C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-03-提交本锅-工艺参数.png' })
console.log({ shot })
