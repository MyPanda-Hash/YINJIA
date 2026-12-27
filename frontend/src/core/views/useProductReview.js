import { reactive } from 'vue'

function dispatchState(res) {
  return {
    productCode: res?.productCode || '',
    dispatched: !!res?.dispatched,
    supervisor: res?.supervisor || '',
    supervisorResolved: !!res?.supervisorResolved,
    canAssign: !!res?.canAssign,
    l2Approver: res?.l2Approver || '',
    isL2: !!res?.isL2Approver,
  }
}

/** 产品搜索可能定位到不在首页、签核后也不再符合筛选的单。只回读刚操作的这一张。 */
export function useProductReview({ currentNo, readState, refresh, warn }) {
  const devDispatch = reactive({ busy: false, ...dispatchState() })
  let request = 0

  async function loadDevDispatchState() {
    const ticket = ++request
    const no = currentNo()
    // 换单时先撤下旧单的按钮资格。迟到的审批身份或分发结果都不能套在新产品上。
    Object.assign(devDispatch, dispatchState())
    if (!no) return
    try {
      const state = await readState(no)
      if (ticket === request && no === currentNo()) Object.assign(devDispatch, dispatchState(state))
    } catch { /* 无法确认身份，保持禁用 */ }
  }

  async function refreshProductReview(no) {
    if (!no || currentNo() !== no) return
    try {
      const refreshed = await refresh({ panelCode: 'RD_PROD_INFO', docNo: no })
      if (refreshed && currentNo() === no) await loadDevDispatchState()
    } catch {
      // 业务操作已经成功，不能把刷新失败误报为审批失败，诱导重复操作。
      if (currentNo() === no) warn()
    }
  }

  return { devDispatch, loadDevDispatchState, refreshProductReview }
}
