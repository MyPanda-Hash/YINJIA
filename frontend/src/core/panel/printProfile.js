/**
 * printProfile.js — 打印「纸型 / 方向」档案 + 打印基线样式(2026-12-09)
 *
 * <p>用户口径:「要做到尽可能适配每个打印机,因为供应商很多……还要能够适应打印机自动调节横着打还是竖着打」。
 *
 * <h3>为什么需要"纸型"这一层</h3>
 * 浏览器**没有**任何 API 能读到打印机的纸型/方向(Chrome 的打印预览也不把设置暴露给页面),
 * 所以"自动识别打印机是横纸还是竖纸"在技术上做不到。能做到的是把选择权显式化:
 * <ol>
 *   <li>`auto`(默认)跟随打印机纸型和方向，`autoP` / `autoL` 只指定方向。
 *       驱动默认纸配对了(联单机默认 241×140 横向),印出来就是横的正的;</li>
 *   <li>`A4` / `A4L` —— 明确声明横竖,给"驱动默认纸是 A4、但实际纸不一样"的机器用;</li>
 *   <li>`ROLL241` / `ROLL241P` —— 针式联单机(241×140 连续纸)，默认横向。</li>
 * </ol>
 * 选择按账号记忆(`localStorage`),下一次打开同一账号的打印弹窗自动回填 —— 这就是"自动"的落点:
 * **选一次,以后自动**。真正换机器/换纸时改一次即可。
 *
 * <h3>为什么基线样式放这里</h3>
 * 全系统所有出纸都经过 `printChannel.printInPage`,基线样式在那里注入 ⇒ **一次覆盖所有版式**
 * (送货单/采购订单/退货单/生产任务单/领料退料/混料记录/面板纸面单据/标签),
 * 不必去 15 个模板里各改一遍。
 * 基线只做**安全项**:线色一律纯黑、背景色强制打印(`print-color-adjust:exact`)。
 * **不动字号、不动线宽** —— 字号/线宽因版式密度而异(见 `docs/development/打印加固与多打印机适配-20261209.md`
 * 的"低/中/高密度单"分级),由各模板自己决定,免得 17 列的混料记录被加字号挤爆。
 */

/** 纸型 id 同时是切换纸型时的默认档。旧版存储值保持原方向，无需迁移。 */
export const PAPER_SIZES = [
  { id: 'auto', label: '自动(跟随打印机)' },
  { id: 'A4', label: 'A4' },
  { id: 'ROLL241', label: '241×140 联单(针式机)' },
]

/** 每个档位对应一个纸型和方向，打印、回填都使用同一个 id。 */
export const PRINT_PAPERS = [
  // `auto` 也**显式写一条** `@page{size:auto}`:模板自己大多声明了 A4,不写这条就盖不掉
  // ⇒ "跟随打印机"变成"还是 A4"。`size:auto` = 用打印机默认纸,这才是真的自动。
  // (margins 不在 auto 里声明,模板自己的 `margin:…` 仍然生效 —— @page 是**逐描述符**级联的)
  { id: 'auto',     size: 'auto',    direction: '自动', css: 'size:auto' },
  { id: 'autoP',    size: 'auto',    direction: '纵向', css: 'size:portrait' },
  { id: 'autoL',    size: 'auto',    direction: '横向', css: 'size:landscape' },
  { id: 'A4',       size: 'A4',      direction: '纵向', css: 'size:A4 portrait;margin:10mm' },
  { id: 'A4L',      size: 'A4',      direction: '横向', css: 'size:A4 landscape;margin:8mm' },
  { id: 'ROLL241P', size: 'ROLL241', direction: '纵向', css: 'size:140mm 241mm;margin:4mm' },
  { id: 'ROLL241',  size: 'ROLL241', direction: '横向', css: 'size:241mm 140mm;margin:4mm' },
]

export function paperSize(id) {
  return PRINT_PAPERS.find((p) => p.id === id)?.size ?? 'auto'
}

/** 纸型标签(弹窗/提示用) */
export function paperLabel(id) {
  const profile = PRINT_PAPERS.find((p) => p.id === id) ?? PRINT_PAPERS[0]
  const label = PAPER_SIZES.find((p) => p.id === profile.size).label
  return profile.id === 'auto' || profile.id === 'ROLL241' ? label : label + ' ' + profile.direction
}

/**
 * 纸型 → `@page{…}` 规则串;空串 = 不改纸型(跟随打印机)。
 * @param {string} [id]
 * @returns {string}
 */
export function paperCss(id) {
  const p = PRINT_PAPERS.find((x) => x.id === id)
  return p && p.css ? `@page{${p.css}}` : ''
}

/**
 * 归一化:未知/空值一律回落 `auto`(库存的旧值、手改的脏值都不会把打印弄崩)。
 * @param {any} id
 */
export function normalizePaper(id) {
  return PRINT_PAPERS.some((x) => x.id === id) ? id : 'auto'
}

const storageKey = (account) => `yj.print.paper.${account ? String(account) : 'default'}`

/**
 * 读账号的纸型记忆。localStorage 不可用(隐私模式/无 window)或没存过时回落 `fallback`(默认 `auto`)。
 * @param {string} [account] 账号(取 `userInfo.account`);空 = 全局默认
 * @param {string} [fallback] 未存过/存脏值时的默认档;出货单传 `ROLL241P`(241×140 联单·纵向)
 * @returns {string} 纸型 id
 */
export function loadPaperPref(account, fallback = 'auto') {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey(account))
    return normalizePaper(raw || fallback)
  } catch {
    return normalizePaper(fallback)
  }
}

/**
 * 记住账号的纸型(打印成功后调一次即可;"选一次,以后自动")。
 * @param {string} [account]
 * @param {string} paperId 纸型 id
 */
export function savePaperPref(account, paperId) {
  try {
    globalThis.localStorage?.setItem(storageKey(account), normalizePaper(paperId))
  } catch { /* 隐私模式/无 localStorage:不影响本次打印 */ }
}

/**
 * 打印基线样式(**所有版式共用**,由 `printChannel` 注入):
 * ① 表格线一律纯黑 —— 模板里 `#444/#666/#333` 这些浅灰在 180~200dpi 的针式/热敏机上
 *    会糊成一段灰,纯黑才留得住;
 * ② `print-color-adjust:exact` —— 否则浏览器默认**不印背景色**,表头灰底全丢,表头与数据行分不开。
 *
 * ⚠ 刻意**不含**字号/线宽:那些必须按版式密度分档,统一加会挤爆高密度表(见文件头)。
 */
export const PRINT_BASE_CSS = '@media print{'
  + '#yj-print-host table,#yj-print-host th,#yj-print-host td{border-color:#000!important}'
  + '#yj-print-host *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}'
  + '}'
