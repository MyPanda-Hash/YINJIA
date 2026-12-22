import { mixSheetLine } from './materialSubstitution.js'
import { displayWeight, fmtWeight, kgPerUnit, sourceWeight, weightUnit } from './mobileWeight.js'

// 下限、上限和称量目标均由服务端按原单位提供，手机只比较四位原始数量。
export function mixLimits(line) {
  const ratio = String(line?.配方比例 ?? '').trim()
  return {
    工艺比例: /^\d+(\.\d+)?$/.test(ratio) ? ratio + '%' : ratio,
    称量目标: round4(line?.称量目标 ?? line?.本批应投 ?? line?.应投),
    允许误差百分比: line?.允许误差百分比,
    允许下限: line?.允许下限,
    允许上限: line?.允许上限,
  }
}

export function mixInRange(line) {
  const qty = round4(line?.实投)
  return qty > 0 && qty >= round4(line?.允许下限 ?? line?.本批应投 ?? line?.应投)
    && (line?.允许上限 == null || qty <= round4(line.允许上限))
}

// 仅用于整单参考量，目标、实际秤值和允许范围始终显示可核对的精度。
export function mixSummary(qty, unit = 'kg') {
  const kg = displayWeight(qty, unit)
  return weightUnit(unit) === 'kg' && kg >= 1 ? String(Math.round(kg * 100) / 100) : fmtWeight(qty, unit)
}

/**
 * mixScan.js — 手机扫码 · **扫码混料**的纯逻辑(2026-11-18;第四轮随「两页结构」改版)
 *
 * <h3>用户口径(原话)</h3>
 * 「在手机扫码里面加一个扫码混料的面版。逻辑:扫工单码,带出一级BOM(2026-11-18 改读混料物料清单,
 *  之前生产领料的是组装物料清单;现按用户口径换成《混料物料清单》),逐项扫物料码,自动获取电子秤的数量,
 *  提交保存一笔,全部扫完,整单保存。保存后自动打印,并且保留单据,重新扫码后进入可以补打印。」
 *
 * <p>第四轮(2026-11-18):「扫码混料,应该和生产领料一样也是跳转到单据的明细里面再开始扫物料码,
 * 解锁对应的物料码,然后根据连接电子秤的取数,点击确认。再扫其他的物料解锁,根据电子秤再确认。
 * 全部物料确认完毕后,才可以提交。设计要和生产领料一致。」</p>
 *
 * <h3>为什么单独一个模块</h3>
 * 工单码解析、行模型归一、「全部确认完毕」的判据、秤值有效性、纸面载荷拼装全是纯函数,
 * 能被 `node --test` 钉住边界;两个页面只负责交互与请求:
 * · 列表页 {@code MobileMixScan.vue}(= 生产领料的 MobilePickList)
 * · 明细页 {@code MobileMixDoc.vue} (= 生产领料的 MobilePickDoc,差别只在数量来自电子秤)
 *
 * 每秤独立请求，同料同批可在解锁后追加，网络重试沿用请求号。
 *
 * <h3>码格式(沿用既有约定,不新造)</h3>
 * · 工单码 = `公司代码@工单号@(1000+工单行号)`,行号 3 位补零(见 print-formats.js 的 woQrText);
 * · 物料码 = `存货编码|批号`(见 scanPick.js 的 parseBarcode)。
 */

/**
 * 解析工单二维码。
 *
 * 规则:公司代码@工单号@(1000+行号),行号 3 位不足补 0。
 * 例:`YJ@GD-2026-10-0220@1002` ⇒ { company:'YJ', orderNo:'GD-2026-10-0220', lineNo:2 }
 *
 * 为什么要减 1000:行号加了 1000 前缀是为了让码里的行号恒为 4 位、便于人眼与扫码枪对齐;
 * 减回去才是 plang.pl_xc 的真实行号。
 *
 * <p>本函数**只认工单二维码**(必须带 @)。手敲的工单号 / 产品名片段不走这里,
 * 由页面的「查询单据」转服务端关键字查 —— 否则物料码 `YJ-SX-001|2026...`
 * 会被误判成工单号(既有单测钉住了这条)。
 *
 * @param {string} raw 扫码枪或手工输入的原串
 * @returns {{ ok: boolean, company: string, orderNo: string, lineNo: number, kind?: string, reason?: string }}
 */
export function parseWorkOrderQr(raw) {
  const text = String(raw == null ? '' : raw).trim()
  if (!text) return { ok: false, company: '', orderNo: '', lineNo: 0, reason: 'empty' }
  const parts = text.split('@')
  if (parts.length < 2) return { ok: false, company: '', orderNo: '', lineNo: 0, reason: 'no-order' }
  const company = String(parts[0] || '').trim()
  const orderNo = String(parts[1] || '').trim()
  if (!orderNo) return { ok: false, company, orderNo: '', lineNo: 0, reason: 'no-order' }
  // 第三段(行号)可选:整单码只到工单号时,行号记 0 表示「整单」
  const lineRaw = parts.length > 2 ? String(parts[2] || '').trim() : ''
  // 第四段(可选)= **领料标记**:2026-11-18 领料单纸面二维码多带一位,
  //   `A`=组装领料 / `M`=混料领料(用户口径「混料和组装的二维码是一样的,需要在二维码上多一位作为标记」)。
  //   老的三段工单码没有这段 ⇒ kind 记空串,行为与以前一模一样。
  const kind = pickKindOf(parts[3])
  if (!lineRaw) return { ok: true, company, orderNo, lineNo: 0, kind }
  const n = Number(lineRaw)
  if (!Number.isFinite(n)) return { ok: false, company, orderNo, lineNo: 0, reason: 'bad-line', kind }
  const lineNo = n >= 1000 ? n - 1000 : n
  return { ok: true, company, orderNo, lineNo, kind }
}

/**
 * 二维码「领料标记」段 → 领料类型。
 *
 * <p>领料单纸面二维码第 4 段:`A`/`组装` ⇒ 组装领料;`M`/`混料` ⇒ 混料领料;
 * 其它值或没有这一段(老工单码)⇒ `''`,`parseWorkOrderQr` 的其余字段与以前一致。
 *
 * @param {any} seg 第 4 段原文
 * @returns {'组装'|'混料'|''}
 */
export function pickKindOf(seg) {
  const s = String(seg == null ? '' : seg).trim().toUpperCase()
  if (!s) return ''
  if (s === 'A' || s === '组装' || s === 'ASSEMBLY') return '组装'
  if (s === 'M' || s === '混料' || s === 'MIX') return '混料'
  return ''
}

/** 四位小数取整(与后端 decimal(18,8) 落库、界面显示同口径) */
export function round4(n) {
  // 与混料重量列相同，最多保留四位小数。
  const v = Number(n)
  if (!Number.isFinite(v)) return 0
  return Math.round(v * 10000) / 10000
}

// 电子秤显示统一为 kg。明细沿用物料档案单位，避免把 1 kg 直接记成 1 g。
export function scaleQty(kg, unit) {
  return sourceWeight(kg, unit) ?? 0
}

/**
 * 明细页行模型:后端 `GET /px/mix/task` 的 `明细` → 页面行。
 *
 * <p>应投量由**后端**按《混料物料清单》算(单件用量 × 排产数量;损耗量 0),页面不再自己乘 ——
 * 一处算、一处显示,免得界面和提交时的校验各算一套。
 *
 * <p>2026-12-09 起一个工单行可以**分多锅**混:后端同时给「整单应投 / 已投 / 剩余应投 / 本批应投」,
 * 页面主口径用 **本批应投** —— 否则第一锅就会把整张工单的料都称进去。
 *
 * @param {any[]} lines 后端明细行
 * @returns {any[]} 每行 { 行号, 编码, 名称, 规格, 单位, 应投, 本批应投, 已投, 剩余应投,
 *                    实投, 待投, 行id, 批号, 已确认 }
 */
export function toMixRows(lines) {
  return (Array.isArray(lines) ? lines : []).map((l, i) => {
    const required = round4(l?.['应投'])
    // 老后端(没跑 2026-12-09 改造)不给 本批应投 ⇒ 退回整单应投,行为与改造前一致
    const need = l?.['本批应投'] == null ? required : round4(l['本批应投'])
    const actual = round4(l?.['实投'])
    const limits = mixLimits(l)
    return {
      ...limits,
      行号: String(l?.['行id'] ?? i + 1),
      编码: String(l?.['物料编号'] ?? '').trim(),
      名称: String(l?.['物料名称'] ?? '').trim(),
      可替代料: Array.isArray(l?.可替代料) ? l.可替代料 : [],
      实投物料编号: String(l?.实投物料编号 || '').trim(),
      实投物料名称: String(l?.实投物料名称 || '').trim(),
      规格: String(l?.['规格型号'] ?? '').trim(),
      单位: String(l?.['单位'] ?? '').trim(),
      应投: required,
      本批应投: need,
      已投: round4(l?.['已投']),
      剩余应投: l?.['剩余应投'] == null ? required : round4(l['剩余应投']),
      实投: actual,
      待投: round4(limits.称量目标 - actual),
      行id: Number(l?.['行id']) || 0,
      批号: String(l?.['物料批次'] ?? '').trim(),
      称量明细: l?.称量明细 || [],
      已确认: mixInRange({ ...limits, 实投: actual, 本批应投: need }),
    }
  })
}

/**
 * 只读明细页的行模型:后端 `GET /px/mix/doc`(一张已保存的混料单)的 `明细` → 页面行。
 *
 * <p>已保存的单**不能再改**:这里只做形状归一(纸面口径用的是字符串重量,页面要数字),
 * 不给 `行id`/`已确认` —— 页面据此判断"这是只读单据"。
 *
 * @param {any[]} lines 后端明细行(应投重量 / 实投重量 / 添加比例 都是纸面口径的字符串)
 * @returns {any[]} 每行 { 行号, 编码, 名称, 规格, 单位, 应投, 实投, 批号, 比例 }
 */
export function toSavedRows(lines) {
  return (Array.isArray(lines) ? lines : []).map((l, i) => ({
    行号: String(l?.['序号'] ?? i + 1),
    编码: String(l?.['物料编号'] ?? '').trim(),
    名称: String(l?.['物料名'] ?? l?.['物料名称'] ?? '').trim(),
    原物料编号: String(l?.原物料编号 || '').trim(),
    原物料名称: String(l?.原物料名称 || '').trim(),
    规格: String(l?.['规格型号'] ?? '').trim(),
    单位: String(l?.['单位'] ?? '').trim(),
    应投: round4(l?.['应投重量']),
    // 2026-12-09:已提交单据的纸面「应投重量」就是**这一锅**的计划量 ⇒ 直接当本批应投显示
    // (页面数量格的主口径是「本批应投」,不补这一项只读页会显示「—」)
    本批应投: round4(l?.['应投重量']),
    实投: round4(l?.['实投重量']),
    批号: String(l?.['物料批次'] ?? '').trim(),
    比例: String(l?.['添加比例'] ?? '').trim(),
    工艺比例: mixLimits(l).工艺比例,
  }))
}

/**
 * 本锅称量进度按各项累计实投计算。
 *
 * 本锅有需求的物料均需确认。已投足且本锅无需补料的项目不占进度。
 * 已提交的历史单只核对有无实投。作业中每项都必须落在允许范围内。
 *
 * @param {any[]} rows {@link toMixRows} 的结果
 * @returns {{ ok: boolean, total: number, done: number, missing: string[] }}
 */
export function mixProgress(rows, readOnly = false) {
  const arr = (Array.isArray(rows) ? rows : []).filter((r) => r?.本批应投 == null || round4(r.本批应投) > 0 || round4(r.实投) > 0)
  const missing = arr.filter(r => round4(r?.实投) <= 0
    || ((!readOnly || r?.允许下限 != null) && !mixInRange(r)))
    .map(r => String(r?.编码 || r?.名称 || ''))
  const total = arr.length
  const done = total - missing.length
  return { ok: total > 0 && missing.length === 0, total, done, missing }
}

/** 同批追加一秤。重试成功后使用服务端累计值，避免重复相加。 */
export function applyConfirm(rows, p) {
  const code = String(p?.code || '').trim()
  if (!code) return { ok: false, reason: 'miss' }
  const qty = round4(p?.qty)
  if (!(qty > 0)) return { ok: false, reason: 'no-qty' }
  const list = Array.isArray(rows) ? rows : []
  // 扫码和保存已由后端核实。回填命中配方行，实投另记，避免额外增加一项需求。
  const original = String(p?.original || code).trim()
  const idx = list.findIndex((r) => String(r?.编码 || '').trim() === original)
  if (idx < 0) return { ok: false, reason: 'miss' }
  const line = list[idx]
  if (line.实投 > 0 && (line.实投物料编号 || line.编码) !== code) return { ok: false, reason: 'material' }
  const batch = String(p?.batch || '').trim()
  if (line.实投 > 0 && line.批号 && batch && batch !== line.批号) return { ok: false, reason: 'batch' }
  line.实投 = round4(p?.total ?? (round4(line.实投) + qty))
  line.实投物料编号 = code
  line.实投物料名称 = p?.name || (line.编码 === code ? line.名称 : '')
  // 2026-12-09:待投按**本批应投**算(分锅混料;老后端没有该字段就退回整单应投)
  const need = round4(line.称量目标 ?? line.本批应投 ?? line.应投)
  line.待投 = round4(need - line.实投)
  line.已确认 = mixInRange(line)
  if (batch) line.批号 = batch
  // 超投不拦死(现场常有多投一点),只把超出量标出来由页面提示
  return { ok: true, line, index: idx, exceed: line.待投 < 0 }
}

/**
 * 从 `/api/dc/monitor` 的响应里取出「电子秤 · 重量」这一个点位的最新读数。
 *
 * ⚠ 返回结构是**扁平的**:`data.points` 是当前选中设备的点位数组(不是嵌在 devices 里),
 * 每个点位 { code, name, valueNum, valueText, unit, at, status }。
 * 2026-10-21 在「工单扫码领料」里实测踩过:按 `devices[].points` 取会永远拿不到值
 * ⇒ 秤一直显示「等待称重」。扫码混料沿用同一口径(同一个数采点位、同一个前端库)。
 *
 * 纯函数:只做形状归一,不碰网络(请求在页面里发),因此可以直接单测。
 *
 * @param {any} payload `/dc/monitor` 的响应体(或它的 data)
 * @returns {{ value:number, at:string, stable:boolean, deviceCode:string }|null}
 */
export function scaleReadingOf(payload) {
  const d = (payload && (payload.data || payload)) || {}
  const points = Array.isArray(d.points) ? d.points : []
  if (!points.length) return null
  // 优先明确的重量点位，兼容名称为空的重量单位点位，不能拿温度等读数当重量。
  const w = points.find(p => /重量|净重|weight/i.test(p.name || '') && (!p.unit || weightUnit(p.unit) === 'kg'))
    || points.find(p => weightUnit(p.unit) === 'kg')
  if (!w) return null
  const v = w.valueNum != null ? Number(w.valueNum) : Number(w.valueText)
  return {
    value: Number.isFinite(v) ? v * kgPerUnit(w.unit) : NaN,
    at: w.at || w.collectAt || '',
    // 数采侧给 status='normal' 才算稳定;报警/超限一律不算
    stable: String(w.status || '') === 'normal',
    invalid: ['alarm', 'stale'].includes(w.status),
    deviceCode: String(d.deviceCode || w.deviceCode || ''),
  }
}

/**
 * 从 `/dc/monitor` 的 `devices[]` 里挑出**电子秤**那台设备的 id。
 *
 * <h3>为什么必须有这一步(2026-11-19 实测)</h3>
 * `/dc/monitor` 不带 `deviceId` 时,后端取的是 `ORDER BY device_type, code` 的**第一台设备**
 * (`DcPlatformService.monitor` 的 {@code target} 默认值)—— 本项目数采表里排在最前的是
 * 「加工设备」,于是扫码混料页永远读到别的设备的点位,秤一直显示「等待称重」。
 * 用户口径是「应该实时抓取电子秤的数据」,所以页面先认准秤设备,再按 `deviceId` 取它的读数。
 *
 * 识别口径(宽进,宁可认错也不认漏——只需在这几台设备里挑):
 * ① `type`(device_type)含「电子秤」或「秤」;② 名称含「秤」;③ 设备号以 `DZ-` 开头。
 *
 * @param {any} payload `/dc/monitor` 的响应体(或它的 data)
 * @returns {number|null} 电子秤设备 id。没有秤则不解锁称重。
 */
export function scaleDeviceIdOf(payload) {
  const d = (payload && (payload.data || payload)) || {}
  const list = Array.isArray(d.devices) ? d.devices : []
  const looksScale = (x) => {
    const type = String(x?.type || x?.deviceType || '')
    const name = String(x?.name || x?.deviceName || '')
    const code = String(x?.code || x?.deviceCode || '')
    return /电子秤|秤/.test(type) || /秤/.test(name) || /^DZ-/i.test(code)
  }
  const hit = list.find(looksScale)
  if (!hit) return null
  const id = Number(hit.id ?? hit.deviceId)
  return Number.isFinite(id) ? id : null
}

/**
 * 判定电子秤读数是否可用于记录实际用量。
 *
 * 实测教训(2026-10-19 采样):库里出现过 `-1.0000` 的脏值,以及同一时刻重复上报。
 * 故取值必须同时满足:重量 > 0、采样时间在窗口内、与上一次读数一致(连续两次相同才认稳定)。
 *
 * @param {any} reading 一次秤读数 { value:number, at:string|Date, stable?:boolean }
 * @param {any} [prev] 上一次读数
 * @param {{ windowMs?: number, now?: number }} [opt]
 * @returns {{ ok: boolean, reason?: 'no-value'|'negative'|'stale'|'unstable', value?: number }}
 */
export function checkScaleReading(reading, prev, opt = {}) {
  const windowMs = opt.windowMs == null ? 10000 : opt.windowMs
  const now = opt.now == null ? Date.now() : opt.now
  const v = Number(reading?.value)
  if (!Number.isFinite(v)) return { ok: false, reason: 'no-value' }
  if (reading?.invalid) return { ok: false, reason: 'unstable' }
  if (v <= 0) return { ok: false, reason: 'negative' }
  const at = reading?.at ? new Date(reading.at).getTime() : NaN
  if (!Number.isFinite(at)) return { ok: false, reason: 'stale' }
  if (Math.abs(now - at) > windowMs) return { ok: false, reason: 'stale' }
  // 秤本身报了稳定标志就直接认
  if (reading?.stable === true) return { ok: true, value: v }
  // 否则要求与上一次读数一致(按 0.001 比较),避免把称重过程中的跳动值抓进去
  const pv = Number(prev?.value)
  if (!Number.isFinite(pv)) return { ok: false, reason: 'unstable' }
  if (Math.abs(v - pv) > 0.001) return { ok: false, reason: 'unstable' }
  return { ok: true, value: v }
}

/**
 * 拼「确认」的请求体(POST /px/mix/scan 的 {@code 确认写入})。
 *
 * 字段名与后端 {@code MixScanService.saveScan} 逐字对应(数据键中文,ADR-0001)。
 *
 * @param {{ order?: object, line?: object, qty: number, batch?: string }} p
 *   order = 单据抬头({工单号, 工单行号, 工单行id, 产品编码, 产品名称});
 *   line  = {@link toMixRows} 的一行({编码, 名称, 应投, 单位});
 *   qty   = 本次实际用量(电子秤读数按物料原单位换算)
 * @returns {object} 请求体
 */
export function buildScanPayload(p) {
  const order = p?.order || {}
  const line = p?.line || {}
  return {
    工单号: String(order.工单号 || '').trim(),
    工单行id: Number(order.工单行id) > 0 ? Number(order.工单行id) : undefined,
    工单行号: Number(order.工单行号) || 0,
    产品编码: String(order.产品编码 || '').trim(),
    产品名称: String(order.产品名称 || '').trim(),
    物料编号: String(line.编码 || '').trim(),
    物料名称: String(line.名称 || '').trim(),
    ...(line.原物料编号 ? { 原物料编号: line.原物料编号 } : {}),
    // 物料批次:物料码是 `存货编码|批号`,批号随码带下来 —— 纸面《成型配料记录》有「物料批次」一列
    物料批次: String(p?.batch || '').trim(),
    // 计划用量:分锅混料时是**本批应投**(服务端提交时会按本批口径重算并分配到行,这里只作留痕)
    计划用量: round4(line.本批应投 != null ? line.本批应投 : line.应投),
    实际用量: round4(p?.qty),
    前次实投: round4(line.实投),
    ...(p?.requestId ? { 请求号: p.requestId } : {}),
    单位: String(line.单位 || '').trim(),
    // 页面上的最大混料重量(kg):只在页面内缓存,**不落库**,带上来让服务端现算本批应投
    最大混料重量: round4(p?.maxWeight),
    ...(order.已混批次 != null ? { 本次锅次: Number(order.已混批次) + 1 } : {}),
  }
}

/**
 * 混料单的纸面口径(2026-11-18 第二轮:用户给了纸样,要求**横板 A4**)。
 *
 * 纸样 = 《成型配料记录》(文件编码 YJ-QR-147),一张 17 列的宽表:
 * ```
 *   序号 | 车间 | 产品编号 | 配方版本号 | 物料编号 | 物料名 | 添加比例 | 应投重量 |
 *   实投重量 | 物料批次 | 开始时间 | 结束时间 | 转速 | 配料批次号 | 物料水分 | 配料人 | 确认人
 * ```
 * 代理(print-agent.ps1 的 Send-MixSheetToPrinter)、浏览器兜底(mixSheetHtml)与
 * 电脑端「混料记录」纸面(`core/views/MixRecordList.vue`)共用这份键。
 *
 * 为什么不再复用「领料单七列表」:纸样是**另一种纸**——列名、列数、纸张(A4 横)都不一样,
 * 硬套领料单版式只会两边都改得四不像。
 */
export const MIX_PAPER = {
  标题: '成型配料记录',
  文件编码: 'YJ-QR-147',
  /** A4 横向:210mm 高 × 297mm 宽(浏览器兜底打印用) */
  纸张: { w: '297mm', h: '210mm' },
}

/**
 * 提交前手填的**工艺参数**(2026-12-06 用户给的图1「配料记录格式要求」)。
 *
 * ```
 *   开始时间  手动输入      结束时间  手动输入
 *   转速      手动输入
 * ```
 * ⇒ 手机扫码混料明细页在「提交本锅」之前填这三格,`/px/mix/save` 随提交一起写库;
 * 纸面《成型配料记录》直接印这些值。
 *
 * 🔴 2026-12-11 用户口径「这个水分是混完料才能填的」⇒ **物料水分不在这一组**:
 * 它挪到「半成品称重 · 打标」页(`MobileSemiPrintDoc.vue`)的「称重提交」时填,见 {@link MIX_MOISTURE}。
 */
export const MIX_PARAMS = [
  { key: '开始时间', type: 'datetime', required: true },
  { key: '结束时间', type: 'datetime', required: true },
  { key: '转速', type: 'text', required: false },
]

/**
 * **物料水分**(2026-12-11 挪位置 + 改必填)。
 *
 * <p>用户口径:「这个水分是混完料才能填的,需要修改一下填写位置。」⇒ 混完料那一刻是
 * 「半成品称重 · 打标」页(混料提交后过秤),水分就在那一步测、那一步填;而且**必填**
 * (纸面《成型配料记录》要印这一格,以前选填、空着也能提交)。
 * 落库仍是 `wo_mixing_list.物料水分`(电脑端混料记录 / 纸面读同一列),不另存一份。
 */
export const MIX_MOISTURE = {
  key: '物料水分',
  label: '物料水分',
  required: true,
  placeholder: '如 8.5%（必填）',
  /** 必填提示(页面与校验共用一句话,避免两处口径不一致) */
  requiredHint: '物料水分必填：混完料才能测，测完填在这里（不填不能称重提交）',
}

/**
 * 称重提交时的「物料水分」校验 + 归一(纯函数,页面与单测共用)。
 *
 * @param {string} v 页面输入值
 * @returns {{ ok: boolean, value: string, reason: string }} ok=false 时 reason='missing'
 */
export function checkMoisture(v) {
  const value = String(v ?? '').trim()
  if (!value) return { ok: false, value, reason: 'missing' }
  // 列的宽度是 nvarchar(30):超长当场拦下,别让它到库里变成截断/8152
  if (value.length > 30) return { ok: false, value, reason: 'too-long' }
  return { ok: true, value, reason: '' }
}

/** `YYYY-MM-DDTHH:mm` / `YYYY-MM-DD HH:mm(:ss)` / `YYYY-MM-DD` → `YYYY-MM-DD HH:mm`(给后端与纸面同一口径) */
export function normDateTime(v) {
  const s = String(v ?? '').trim().replace('T', ' ').replace(/\//g, '-')
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00`
  return s.slice(0, 16)
}

/**
 * 提交前的工艺参数校验 + 归一(纯函数,页面与单测共用)。
 *
 * <p>2026-12-11 起只校验 开始/结束时间;物料水分不在这里(已挪到称重提交,见 {@link checkMoisture})。
 *
 * @param {{开始时间?:string,结束时间?:string,转速?:string}} p
 * @returns {{ ok: boolean, missing: string[], values: {开始时间:string,结束时间:string,转速:string} }}
 */
export function checkMixParams(p) {
  const values = {
    开始时间: normDateTime(p?.开始时间),
    结束时间: normDateTime(p?.结束时间),
    转速: String(p?.转速 ?? '').trim(),
  }
  const missing = []
  if (!values.开始时间) missing.push('开始时间')
  if (!values.结束时间) missing.push('结束时间')
  if (missing.length) return { ok: false, missing, values, reason: 'missing' }
  if (values.结束时间 < values.开始时间) return { ok: false, missing: [], values, reason: 'end-before-start' }
  return { ok: true, missing: [], values, reason: '' }
}

/**
 * 「提交(整单保存)」的请求体(2026-12-06 起带工艺参数)。
 *
 * 字段名与后端 {@code MixScanService.saveDoc} 逐字对应(数据键中文,ADR-0001);
 * 确认人由服务端按**提交账号**自动写(图1「扫码后根据账户自动填」),前端不传。
 *
 * <p>2026-12-11:**不再带物料水分**(它改在称重提交时填,见 {@link MIX_MOISTURE});
 * 服务端那句 `COALESCE(NULLIF(?,''), 物料水分)` 仍留着,老版本 App 带了也不会丢。
 *
 * @param {{ order?: object, params?: object, maxWeight?: number }} p
 *   maxWeight = 页面上的最大混料重量(只在页面内缓存,不落库;带给服务端现算本批应投)
 * @returns {object} {工单号, 工单行号, 最大混料重量, 开始时间, 结束时间, 转速}
 */
export function buildSaveDocPayload(p) {
  const order = p?.order || {}
  const values = checkMixParams(p?.params).values
  return {
    工单号: String(order.工单号 || '').trim(),
    工单行号: Number(order.工单行号) || 0,
    最大混料重量: round4(p?.maxWeight),
    ...(order.已混批次 != null ? { 本次锅次: Number(order.已混批次) + 1 } : {}),
    开始时间: values.开始时间,
    结束时间: values.结束时间,
    转速: values.转速,
  }
}

/**
 * 把 `/px/mix/doc` 的返回拼成**专用纸表**的打印载荷。
 *
 * @param {{ docNo: string, data?: object }} p
 * @returns {object} { 标题, 领料单号, 打印日期, 纸面:{…整单抬头…}, 明细:[{物料编号,物料名,添加比例,应投重量,实投重量,物料批次}] }
 */
export function buildMixSlipPayload({ docNo, data, label } = {}) {
  const d = data || {}
  const no = String(docNo || d['单据编号'] || '').trim()
  return {
    标题: String(d['标题'] || MIX_PAPER.标题),
    // 任务单号:打印缓存/站点列表里认单用(纸面上的号是「配料批次号」)
    领料单号: no,
    打印日期: String(d['单据日期'] || '').trim().slice(0, 10),
    // 整张单只有一格的抬头数据(代理按固定版式取;缺的字段留空,纸上就是空格子)
    纸面: {
      标题: String(d['标题'] || MIX_PAPER.标题),
      文件编码: String(d['文件编码'] || MIX_PAPER.文件编码),
      // 序号沿用服务端返回的锅次，旧记录没有序号时按 1 显示
      序号: Number(d['序号']) > 0 ? Number(d['序号']) : 1,
      车间: String(d['车间'] || '').trim(),
      产品编号: String(d['产品编号'] || '').trim(),
      配方版本号: String(d['配方版本号'] || '').trim(),
      开始时间: String(d['开始时间'] || '').trim(),
      结束时间: String(d['结束时间'] || '').trim(),
      转速: String(d['转速'] || '').trim(),
      配料批次号: String(d['配料批次号'] || no),
      物料水分: String(d['物料水分'] || '').trim(),
      配料人: String(d['配料人'] || d['创建人'] || '').trim(),
      确认人: String(d['确认人'] || '').trim(),
    },
    明细: Array.isArray(d['明细']) ? d['明细'].map(row => mixSheetLine(row, label)) : [],
  }
}
