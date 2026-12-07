const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(async () => {
  const scripts = [...document.scripts].map((s) => s.src).filter(Boolean)
  let cachesKeys = []
  try { cachesKeys = await caches.keys() } catch (e) { cachesKeys = ['ERR ' + e.message] }
  let sw = []
  try { sw = (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope) } catch (e) { sw = ['ERR ' + e.message] }
  // 沿 DOM 往上找 DocSelectRail 的组件实例(带 dateRange/dateFrom 的那个)
  let info = null
  let el = document.querySelector('.dsr-date')
  for (let i = 0; el && i < 8; i++) {
    const inst = el.__vueParentComponent
    const st = inst && inst.setupState
    if (st && ('dateRange' in st || 'dateFrom' in st)) {
      info = {
        comp: inst.type && (inst.type.name || inst.type.__name || 'anon'),
        dateRange: st.dateRange,
        dateFrom: st.dateFrom,
        dateTo: st.dateTo,
        propsDateFrom: inst.props && inst.props.dateFrom,
        propsDateTo: inst.props && inst.props.dateTo,
      }
      break
    }
    el = el.parentElement
  }
  return { scripts, cachesKeys, sw, info }
}), null, 2))
