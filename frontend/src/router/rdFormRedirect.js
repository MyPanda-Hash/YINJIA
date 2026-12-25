import { isRdEditPanel } from '../core/views/productDraft.js'

// 兼容旧收藏和历史链接。已有单据必须按单号打开，不能误入空白纸面。
export function rdFormRedirect({ path, params, query, hash }) {
  if (!/^\/panelx\/form\//i.test(path)) return
  const panel = String(params.panelCode || '').toUpperCase()
  if (!isRdEditPanel(panel)) return
  const { code, ...target } = query
  const no = Array.isArray(code) ? code[0] : code
  if (no && !target.docNo) target.docNo = no
  return { path: `/panelx/list/${panel}`, query: target, hash, replace: true }
}
