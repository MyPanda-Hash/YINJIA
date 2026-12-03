// 第 17 轮:回归 —— 供应商采购打印(副本面板)与检验单族页签仍正常
const task = await taskSpace('rail-sort-inspect')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || ''
  const q = async (panelCode, tab) => {
    const condition = tab === 'all' ? {} : { _statusTab: tab }
    const r = await fetch('/api/px/queryFormDataList', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode, pageNo: 1, pageSize: 20, condition }),
    })
    const j = await r.json().catch(() => ({}))
    const list = j.data?.list || []
    const stat = {}
    for (const d of list) stat[d['单据状态'] || '(空)'] = (stat[d['单据状态'] || '(空)'] || 0) + 1
    return { status: r.status, code: j.code, msg: j.message, total: j.data?.totalSize, stat }
  }
  return {
    // 副本面板:状态行记在源面板名下,过滤必须照样生效(以前不折算就会恒为空)
    SUPPLIER_todo: await q('SUPPLIER_PU_ORDER', 'todo'),
    SUPPLIER_all: await q('SUPPLIER_PU_ORDER', 'all'),
    // 检验单族回归:done/todo 仍按原口径走(不认订单那套)
    QC_PROC_INSP_todo: await q('QC_PROC_INSP', 'todo'),
    QC_PROC_INSP_done: await q('QC_PROC_INSP', 'done'),
    // 没登记页签的面板:传了残留键也必须被忽略(不能静默少一半数据)
    PURCHASE_IN_todo: await q('PURCHASE_IN', 'todo'),
  }
})
console.log(JSON.stringify(out, null, 2))
