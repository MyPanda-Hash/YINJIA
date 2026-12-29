/**
 * 列表页「按单号定位（?focus=）」的公共口径（2026-11-20）。
 *
 * 【用户报障】「立项查询」（全屏预览浮层）里点某一行 /「跳转」，页面回到**第一张草稿**，
 *   不是目标单据。根因：跳转发生在 closeApprovalPreview() 的 load() **之后**，
 *   且 router.push 到同一 path 只改 query ⇒ 组件不重挂、load 不重跑，?focus= 从未被消费。
 *
 * 这里只放**纯函数**（不引 vue / 路由），让两处消费方共用同一份键序，避免
 *   「load 里按 编号 找、跳转里按 单据编号 找」各写一套又慢慢漂移：
 *   ① 列表行契约的单号键序：编号 → 单据编号 → 锭号
 *      （QueryService.loadDocs 对每张单都 `doc.put("编号", no)`；其余是历史面板兜底键）；
 *   ② 预览跨页跳转用精确单号重新读取。
 * 单测见 docFocus.test.js；消费方接线在 views/PanelxList.vue（consumeFocusQuery / load）。
 */

/** 一行单据的定位键：编号 → 单据编号 → 锭号（空行/非对象返回空串） */
export function docNoOf(row) {
  if (!row || typeof row !== 'object') return ''
  return String(row['编号'] || row['单据编号'] || row['锭号'] || '').trim()
}

/** 在列表里按单号找下标；单号为空或找不到返回 -1 */
export function findDocIndex(rows, no) {
  const key = String(no ?? '').trim()
  if (!key || !Array.isArray(rows)) return -1
  return rows.findIndex((r) => docNoOf(r) === key)
}

// 目标页签可能已经打开并停在旧单，生单后以服务端回执为准。
export function generatedDocTarget(path, number) {
  const docNo = String(number ?? '').trim()
  return docNo ? { path, query: { docNo } } : path
}

/**
 * `?docNo=单号` 定向取数后的回退判定（2026-11-20）。
 *
 * <p>docNo 是「按单号打开一张单」的深链：列表按单号过滤后再显示那张单，所以不受分页/页签影响。
 * 但目标如果在当前账号的**可见范围外**（别人的单 / 已作废 / 不存在 / 前后端版本不一致），
 * 过滤结果就是 0 行 —— 旧写法停在一个 0/0 的空白列表页，用户看到的仍然不是所点的那张单。
 * 只返回同前缀的相似单号也视为未找到，调用方要清筛选、恢复列表并明确提示。</p>
 *
 * @param {string} no URL 上的 ?docNo=（会去两端空白）
 * @param {Array} rows 定向取数后的列表
 * @returns {boolean} true = 需要回退
 */
export function shouldRestoreAfterDocNo(no, rows) {
  const key = String(no == null ? '' : no).trim()
  if (!key) return false
  return Array.isArray(rows) && findDocIndex(rows, key) < 0
}

/** 兼容旧服务的 _docNo 模糊查询，返回前必须按实际单号核对。 */
export async function fetchPreviewTarget(query, panelCode, no) {
  const result = await query({
    panelCode, condition: { _exactDocNo: no, _docNo: no }, pageNo: 1, pageSize: 20,
  })
  return result.list?.find(row => docNoOf(row) === no)
}
