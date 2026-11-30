/**
 * docRailPoNo.js — 左栏「单据选择」里**采购订单号**这一格的显示口径(唯一真源,2026-12-02)。
 *
 * 为什么需要它:合单生单(PushGenerateHandler 2026-11-13)会把**全部**来源采购订单号写进
 * 表头「采购订单号」,以「、」串起来 => "YJ-20261110-03、YJ-20261109-03"。
 * 送货暂收单/来料检验单这类单据一张单常常挂 2~5 张采购订单,左栏那一格于是被撑得极宽,
 * 别的列全被挤走(左栏只能靠拖宽或横向滚动看),还不如只留一个号。
 *
 * 用户口径(2026-12-02):「只显示一个采购订单号,并且用...表示有多个订单号。」
 *
 * 口径细节:
 *   · 只有一个号(绝大多数字段值就是单号)⇒ **原样显示**,不额外加东西;
 *   · 多个号 ⇒ 取**第一个**(= 最早那张订单、也就是合单里的主单,与明细行序一致)+ `...`;
 *   · 分隔符与后端 `KingdeePushService.addDocNos` **同一套** `[、,，;；/\s]+`
 *     —— 别在前端另立一套,否则"后端认得出的多单、左栏却显示成一个号";
 *   · 空/缺值 ⇒ 空串(左栏留空,不显示 '-' 之类占位)。
 *
 * 本文件是纯函数(无 Vue、无请求),供 PanelxList 与 node:test 共用。
 */

/** 单号串的分隔符(与后端 addDocNos 对齐:`订单1、订单2` / `订单1,订单2` / `订单1;订单2` / 空白) */
export const PO_SPLIT_RE = /[、,，;；/\s]+/

/**
 * 把「采购订单号」原值收敛成一格显示文本:首个单号 + 多单时追加 `...`。
 * @param {unknown} raw 表头「采购订单号」原值(可能是单号、多单串、null)
 * @returns {string}
 */
export function firstPoNo(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  const tokens = s.split(PO_SPLIT_RE).filter((t) => t !== '')
  if (!tokens.length) return ''
  return tokens.length > 1 ? tokens[0] + '...' : tokens[0]
}

/**
 * 造一个左栏列对象:值由 {@link firstPoNo} 从行键派生(多单只显示第一个)。
 *
 * `titleFor` 是配套的**悬停提示**:格子里只印一个号,鼠标停上去仍能看到**全部**订单号
 * (不改库、也不改纸面,纯粹让"被省略掉的那几个号"还能被查到)。
 * @param {string} [label] 行键(= yj_field.label),默认「采购订单号」
 * @returns {{label:string, align:string, derive:(row:object)=>string, titleFor:(row:object)=>string}}
 */
export function poRailColumn(label = '采购订单号') {
  return {
    label,
    align: 'left',
    derive: (row) => firstPoNo(row?.[label]),
    titleFor: (row) => String(row?.[label] ?? '').trim(),
  }
}
