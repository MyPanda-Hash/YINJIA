const task = await taskSpace('wol-recipe-remove-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/sys/org', { timeout: 40000 })
await page.waitForTimeout(3000)

const info = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const roles = await (await fetch('/api/sys/role/list', { headers: h })).json()
  const list = roles.data || []
  const normal = list.find((r) => (r.roleName || '').includes('普通用户')) || list[0]
  const detail = await (await fetch(`/api/sys/role/${normal.id}/panels`, { headers: h })).json()
  const d = detail.data || {}
  const allPanels = (d.modules || []).flatMap((m) => m.panels || [])
  const wo = allPanels.find((p) => p.panelCode === 'WORK_ORDER_LIST')
  return {
    role: { id: normal.id, name: normal.roleName },
    actions: wo ? wo.actions : null,
    hasRecipeAction: wo ? (wo.actions || []).some((a) => a[0] === 'recipe') : null,
    hasRecipeLabel: wo ? (wo.actions || []).some((a) => (a[1] || '').includes('混料')) : null,
    workOrderPanelFound: !!wo,
  }
})
console.log(JSON.stringify(info, null, 2))
await task.finish({ keep: [] })
