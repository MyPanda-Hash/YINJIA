// 金蝶云·星辰单据/基础资料同步 · 共享核心(由 sync.mjs / init-sync.mjs 调用)
// 支持多类型注册表(DOCS):订单(SO_ORDER/PU_ORDER,头+行) + 基础资料档案(archive:true,单表,12 个)
//   订单 mode='incremental'(增量): 已审核 + 时间窗(默认31天),计划任务高频跑
//   订单 mode='init'(初始化/复核): 全量(无时间窗),首次部署与定期对账用
//   档案(archive): 不做时间窗/状态过滤,每轮全量列表 + 指纹跳过(指引 §四.3;量小约4600条/46页)
//
// 关键机制:
//   指纹跳过  : 列表级字段指纹存 头表.外部指纹,无变化的单/档案不调详情
//   幂等      : 外部数据ID 唯一索引,重拉=覆盖更新;订单镜像 yj_doc_status,档案不写(无审核流)
//   授权轮换  : outerInstanceId 自动获取 appKey/appSecret(24h轮换),1030002006 自愈
//   窗口端点  : modify_end_time 前移 endBiasMinutes(实测端点=now会偶发漏单,前移规避)
//   档案映射  : 敏感字段(AES密文)按指引 §四.6 起步策略跳过置空,界面在金蝶维护
import { readFileSync, writeFileSync, existsSync, unlinkSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { fetchAppToken, kingdeeGet } from './kingdee-client.mjs';
import { makeLogger, confirmBatch, backupBeforeWrite } from './safety.mjs';
import { setSecret, dec, cryptoStats, resetCryptoStats } from './kingdee-crypto.mjs';
import { EXTRA, EXTRA_LINES } from './kingdee-extra-fields.mjs';
// 2026-11-26 方案二:金蝶「采购入库单」驱动的采购订单行执行量刷新(谁收了货 ⇒ 哪张订单必刷)
import { inboundWatchedPoNos } from './inbound-watch.mjs';

/** 全并集自动映射(生成器产出):dec=解密 / join=数组拼接 / str=文本;键缺省置 null;
 *  a 支持 dotted 路径(如 bomentity.contact_country_name = 子实体首行取值) */
function autoExtra(code, d) {
  const list = EXTRA[code];
  if (!list || !list.length) return {};
  const out = {};
  for (const e of list) {
    let v;
    if (e.a.includes('.')) {
      const [arr, key] = e.a.split('.');
      const elem = (d && (d[arr] || []))[0];
      v = elem ? elem[key] : undefined;
    } else v = d ? d[e.a] : undefined;
    if (v === undefined || v === null || v === '') { out[e.c] = null; continue; }
    if (e.t === 'dec') out[e.c] = dec(v);
    else if (e.t === 'join') out[e.c] = Array.isArray(v) ? JSON.stringify(v).slice(0, 450) : str(v);
    else out[e.c] = str(v);
  }
  return out;
}

/** 订单行级自动映射(键取自 material_entity 元素) */
function autoExtraLines(code, lineElem) {
  const list = EXTRA_LINES[code];
  if (!list || !list.length || !lineElem) return {};
  const out = {};
  for (const e of list) {
    const v = lineElem[e.a];
    if (v === undefined || v === null || v === '') { out[e.c] = null; continue; }
    if (e.t === 'dec') out[e.c] = dec(v);
    else if (e.t === 'join') out[e.c] = Array.isArray(v) ? JSON.stringify(v).slice(0, 450) : str(v);
    else out[e.c] = str(v);
  }
  return out;
}

const HERE = dirname(fileURLToPath(import.meta.url));

// 正式账套已清理的销售出库镜像。仅使用本机清单里的金蝶 ID，不按日期或单号前缀拦截。
// 增量、月度复核和强制重拉共用此规则。长 ID 必须保留字符串精度。
export function excludedSaleOutIds(database, code, dir = HERE) {
  if (database !== 'HSDZ_MES' || code !== 'SALE_OUT') return new Set();
  const file = join(dir, 'HSDZ_MES.sale-out-exclusions.json');
  if (!existsSync(file)) return new Set();
  const ids = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !/^\d+$/.test(id))) {
    throw new Error('销售出库排除清单须为金蝶 ID 字符串数组');
  }
  return new Set(ids);
}
const N_SYNC_USER = '金蝶同步'; // 星辰审核人缺失时 yj_doc_status.shr 的兜底留痕

/** 来料检验自定义字段键登记表:各账套在金蝶界面定义后,把键 ID 加进来(值 是/否)。
 *  测试沙箱(Wyaf4sPe): custom_field__1__62jiaob3z7yj97(2026-09-18 定义,CL004 实测全链路通);
 *  真实账套(359797): custom_field__1__62tvoyr1j4fa —— 商品档案**新增的第 4 个自定义字段**
 *    (2026-10-03 实测:该账套商品 custom_field 恰好 4 键,前三键为老字段(规格/装箱量,长期有值),
 *     此键最新且取值只有「是」,命中 YJ-XH-001/002、YJ-TJHZ-001/006、YJ-YKRS-007/008/009/014 共 8 个商品;
 *     接口不返回自定义字段的显示名,键↔字段名的对照凭据见
 *     tools/archive/_probe-material-cf.mjs 与 tools/archive/_material-cf-probe.json)。
 *  ⚠ 登记表一变,商品档案存量行的值必须补拉一次全量:
 *     node sync.mjs --refresh=BD_MATERIAL --yes   (理由见 BD_MATERIAL 条目 cfRefresh 注释)。 */
const CF_INSPECTION_KEYS = ['custom_field__1__62jiaob3z7yj97', 'custom_field__1__62tvoyr1j4fa'];

/** 从商品详情取来料检验值(值 是/否)。口径(用户 2026-10-03):**没有填写「是」的,一律按「否」**——
 *  金蝶侧未勾选时接口回空串,故登记键里取不到「是」就写「否」,不再落空值(与迁移
 *  tools/migrate-inv-inspection-default-no.sql 的存量回填同口径,两侧一致)。
 *  custom_field 可能是对象,也可能是 JSON 字符串(列表/详情两种形态都实测见过);
 *  多账套共用登记表:取第一个有值的键(沙箱与真实账套的键不会同时出现,互不干扰)。 */
function cfInspection(d) {
  let cf = (d && d.custom_field) || {};
  if (typeof cf === 'string') { try { cf = JSON.parse(cf); } catch { cf = {}; } }
  for (const k of CF_INSPECTION_KEYS) {
    const v = String(cf[k] ?? '').trim();
    if (v) return v;
  }
  return '否';
}

/** 商品档案「自定义字段复核」时间窗(天)。
 *  为什么需要:金蝶**商品列表**接口只回 35 个标准键——既没有 custom_field 也没有 modify_time(2026-10-03
 *  实测),而本同步器的「指纹跳过」用的就是列表行 ⇒ 来料检验这类自定义字段在商品上**改了什么都看不出来**,
 *  不主动重取详情就永远同步不到(存量 3837 行里 来料检验 只有 1 行有值即为证)。
 *  办法:列表接口支持 modify_start_time/modify_end_time 过滤(实测近7天16条/31天110条/60天781条),
 *  自定义字段编辑**会**推进商品的 modify_time(那 8 个 来料检验=是 的商品正落在近 7 天窗口内)⇒
 *  把窗内商品圈出来,给它们的指纹追加一个**当日戳**:同一天至多重取一次详情,之后指纹一致即跳过,
 *  成本有界(每天 ≤ 窗内条数),且不必每 5 分钟把 3852 个商品详情重拉一遍。 */
const CF_REFRESH_WINDOW_DAYS = 31;

/** 订单类「明细复核日戳」(2026-11-23,用户报「金蝶改了采购订单,MES 数量/行数没跟上」)。
 *
 *  【为什么会漏】金蝶**订单列表**接口只回表头 18 个键(实测 pur_order:create_time / bill_date / id /
 *  bill_no / bill_status / bill_close_state / supplier_id,_name,_number / emp_id,_name,_number / remark /
 *  io_status / real_io_status / delivery_type_id,_name,_number)——**没有数量、金额、明细行、修改时间、
 *  审核时间**。而本同步器的「指纹跳过」判的正是列表行 ⇒ 在金蝶做「弃审 → 改分录(改数量/加行/删行) →
 *  重审」这类改单,那 9 项表头指纹前后一模一样,于是被**永久**判「无变化跳过」,MES 一直停在老版本。
 *  实测 2026-11-23:YJ-20261117-01 金蝶 3 行 100/15/70、审核时间 11-23 14:03,而 MES 还是 11-19 那版
 *  2 行 50/15(窗口内 168 张已审核订单里只此一张不一致)。注:`init-sync.mjs` 也不强制刷新
 *  (强制只认 `--refresh=`),所以月度复核同样修不好。
 *
 *  【办法】同商品自定义字段复核的先例:增量模式下给**订单**指纹追加当日戳 ⇒ 每天第一轮把「近
 *  windowDays 窗口内」的订单详情全部重取一次(当前约 170 张,详情节流 120ms ⇒ 约 40 s),之后同一天
 *  指纹一致即跳过;最坏延迟 1 天。要立刻补某一张:`node sync.mjs --refresh-bill=<单号>`。 */
const orderDailyStampOnly = (mode, today) => (mode === 'incremental' ? '|D' + today : '');

/**
 * 金蝶「销售出库单」的业务类型 trans_type → MES「出库类别」字典值(普通销售 / 销售退货)。
 *
 * 实测口径:真实账套(2026-11-28)`sal_out_bound` 的 `trans_type` 多数为 '2',
 * 且 MES 转ERP 推送销售出库单时也是写死 `trans_type='2'`(KingdeePushService:345),
 * 故 '2' = 普通销售。字典只有两值,其它取值**不猜**(空串)——猜错比空更难发现。
 *
 * ⚠ 2026-11-29 回灌实测:2025 年的历史出库单 `trans_type` 不是 '2'(有的为空),
 *   这里若返回 null 会撞 `bd_sale_out.业务类型` NOT NULL ⇒ 整单 INSERT 失败
 *   (首轮 5,644 张里失败 5,243 张)。⇒ 未知值必须写**空串**(与库内既有 417 行的空值同口径),
 *   不能写 null。
 * (销售退货走另一张单据 `sal_in_bound` / MES `SALE_IN`,不在此列。)
 */
const saleOutTypeOf = (v) => (String(v ?? '') === '2' ? '普通销售' : '');

// ---------- 类型注册表 ----------
// 订单条目:{ code,label,listPath,detailPath,headTable,lineTable,fingerprintOf,mapHead,mapLines }
// 档案条目:{ code,label,archive:true,listPath,detailPath(可空=仅列表),table,codeCol,
//            fingerprintOf,mapArchive(d,ctx),afterList(rows,ctx)? }
//   ctx 跨条目共享:BD_MATGRP.afterList 登记 id→名称,供 BD_MATERIAL 解析 所属类别;
//   分类条目用自身列表建 id→编码 映射解析 上级编码(指引 §四.7)。
export const DOCS = [
  // ══════════ 基础资料档案(12;指引 §二映射,先于订单同步) ══════════
  {
    code: 'BD_SETTLE', label: '结算方式', archive: true,
    listPath: '/jdy/v2/bd/settlement_type', detailPath: null, // 仅列表接口
    table: 'bs_settle_type', codeCol: '名称',
    fingerprintOf: (r) => [r.name, r.enable, r.is_default].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d) {
      const en = Number(d.enable);
      return { 名称: str(d.name), 是否默认: d.is_default === true, 停用: en === 0, 状态: en === 0 ? '停用' : '启用', 备注: null, __cancel: 'N' };
    },
  },
  {
    code: 'BD_CUSGRP', label: '客户分类', archive: true,
    listPath: '/jdy/v2/bd/customer_group', detailPath: null,
    table: 'bs_customer_group', codeCol: '编码',
    fingerprintOf: (r) => [r.number, r.name, r.level, r.is_leaf, r.parent_id, r.remark].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    afterList(rows, ctx) { ctx.cusgrpById = new Map(rows.map((r) => [String(r.id), r.number])); },
    mapArchive(d, ctx) {
      return { 编码: str(d.number), 名称: str(d.name), 级次: str(d.level), 是否叶子节点: d.is_leaf === true,
        上级编码: (ctx.cusgrpById && ctx.cusgrpById.get(String(d.parent_id))) || null,
        备注: str(d.remark), 停用: 0, 状态: '启用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_SUPGRP', label: '供应商分类', archive: true,
    listPath: '/jdy/v2/bd/supplier_group', detailPath: null,
    table: 'bs_supplier_group', codeCol: '编码',
    fingerprintOf: (r) => [r.number, r.name, r.level, r.is_leaf, r.parent_id].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    afterList(rows, ctx) { ctx.supgrpById = new Map(rows.map((r) => [String(r.id), r.number])); },
    mapArchive(d, ctx) {
      return { 编码: str(d.number), 名称: str(d.name), 级次: str(d.level), 是否叶子节点: d.is_leaf === true,
        上级编码: (ctx.supgrpById && ctx.supgrpById.get(String(d.parent_id))) || null,
        停用: 0, 状态: '启用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_MATGRP', label: '商品分类', archive: true,
    listPath: '/jdy/v2/bd/material_group', detailPath: '/jdy/v2/bd/material_group_detail', // 详情是超集:parent_id/description/creator/modifier 仅详情有(仅61条,成本可忽略)
    table: 'bs_material_group', codeCol: '编码',
    fingerprintOf: (r) => [r.number, r.name, r.level, r.is_leaf, r.parent_id, r.modify_time].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    afterList(rows, ctx) { ctx.matgrpById = new Map(rows.map((r) => [String(r.id), r.number])); ctx.matgrpNameById = new Map(rows.map((r) => [String(r.id), r.name])); },
    mapArchive(d, ctx) {
      return { 编码: str(d.number), 名称: str(d.name), 级次: str(d.level), 是否叶子节点: d.is_leaf === true,
        上级编码: (ctx.matgrpById && ctx.matgrpById.get(String(d.parent_id))) || null,
        备注: str(d.description), 创建人: str(d.creator_name), 修改人: str(d.modifier_name),
        创建时间: str(d.create_time), 修改时间: str(d.modify_time),
        停用: 0, 状态: '启用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_CUR', label: '币别', archive: true,
    listPath: '/jdy/v2/bd/currency', detailPath: '/jdy/v2/bd/currency_detail',
    table: 'bs_currency', codeCol: '编码',
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.rate, r.sign, r.exc_type].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    afterList(rows, ctx) { ctx.currencyNameById = new Map(rows.map((r) => [String(r.id), r.name])); },
    mapArchive(d) {
      const en = Number(d.enable);
      return { 编码: str(d.number), 名称: str(d.name), 币别符号: str(d.sign), 汇率: num(d.rate),
        汇率类型: d.exc_type === '1' ? '固定汇率' : d.exc_type === '2' ? '浮动汇率' : null,
        金额小数位: d.amt_precision == null ? null : Number(d.amt_precision), 单价小数位: d.price_precision == null ? null : Number(d.price_precision),
        创建人: str(d.creator_name), 创建时间: str(d.create_time), 修改人: str(d.modifier_name), 修改时间: str(d.modify_time),
        停用: en === 0, 状态: en === 0 ? '停用' : '启用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_UOM', label: '计量单位', archive: true,
    listPath: '/jdy/v2/bd/measure_unit', detailPath: '/jdy/v2/bd/measure_unit_detail',
    table: 'bs_uom', codeCol: '计量单位编码',
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.precision].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d) {
      return { 计量单位编码: str(d.number), 计量单位名称: str(d.name),
        小数位数: d.precision == null ? null : Number(d.precision), // 物理列=小数位数(标签展示为数量小数位)
        长编码: str(d.long_number), 单位类型: num(d.conversion_type), 精度处理: num(d.precision_account),
        是否叶子节点: d.is_leaf === true, 级次: num(d.level),
        创建时间: str(d.create_time), 修改时间: str(d.modify_time),
        停用: d.enable !== '1', 状态: d.enable === '1' ? '启用' : '停用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_DEPT', label: '部门', archive: true,
    listPath: '/jdy/v2/bd/department', detailPath: '/jdy/v2/bd/department_detail',
    table: 'bs_dept', codeCol: '部门编码',
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.parent_name, r.comment].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d) {
      return { 部门编码: str(d.number), 部门名称: str(d.name), 负责人: null, 上级部门: str(d.parent_name),
        级次: str(d.level), 长编码: str(d.long_number), 部门全称: str(d.full_name), 上级编码: str(d.parent_number),
        是否叶子节点: d.is_leaf === true,
        备注: str(d.comment), 停用: d.enable !== '1', 状态: d.enable === '1' ? '启用' : '停用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_EMP', label: '职员', archive: true,
    listPath: '/jdy/v2/bd/emp', detailPath: '/jdy/v2/bd/emp_detail',
    table: 'bs_emp', codeCol: '员工编码',
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.department_name].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d) {
      // 敏感字段(手机/证件号/邮箱/生日/微信)解密落库
      const g = String(d.gender);
      return { 员工编码: str(d.number), 员工名称: str(d.name), 所属部门: str(d.department_name),
        部门编码: str(d.department_number), 性别: g === '1' ? '男' : g === '0' ? '女' : null,
        入职日期: str(d.hire_date), 离职日期: str(d.leave_date),
        手机: dec(d.mobile), 证件号码: dec(d.id_number),
        邮箱: dec(d.email), 生日: dec(d.birthday), 微信: dec(d.wechat),
        停用: d.enable !== '1', 状态: d.enable === '1' ? '启用' : '停用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_STORE', label: '仓库', archive: true,
    listPath: '/jdy/v2/bd/store', detailPath: '/jdy/v2/bd/store_detail',
    table: 'bs_wh', codeCol: '仓库编码',
    // 指纹必须含 is_allow_freight：它映射到 bs_wh.启用仓位管理，是"这个仓要不要填仓位"的总闸门
    //   (ButtonService.ensureBinRequiredFilled / StockLedgerService.ensureBinValid 都只看这一列)。
    //   漏进指纹的后果(2026-12-01 实测)：在金蝶仓库档案里勾了「启用仓位管理」，列表行指纹没变 ⇒
    //   永久判"无变化跳过"，MES 永远 0，转ERP 也就永远不校验/不带仓位。
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.address, r.storekeeper_name,
      r.is_allow_freight, r.allow_negative].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d) {
      return { 仓库编码: str(d.number), 仓库名称: str(d.name), 仓库地址: str(d.address),
        负责人: str(d.storekeeper_name), 仓库管理员编码: str(d.storekeeper_number),
        仓库分类: str(d.group_name), 仓库分类编码: str(d.group_number),
        国家: str(d.country_name), 省: str(d.province_name), 市: str(d.city_name), 区: str(d.district_name),
        启用仓位管理: d.is_allow_freight === true,
        允许零库存出库: d.allow_negative === true || d.is_allow_neg === true || String(d.allow_negative) === 'true' || String(d.is_allow_neg) === 'true',
        联系电话: dec(d.mobile),
        停用: d.enable !== '1', 状态: d.enable === '1' ? '启用' : '停用', __cancel: 'N' };
    },
  },
  {
    code: 'BD_MATERIAL', label: '商品', archive: true,
    listPath: '/jdy/v2/bd/material', detailPath: '/jdy/v2/bd/material_detail',
    table: 'bs_inv', codeCol: '存货编码',
    // cfRefresh:商品带金蝶自定义字段(来料检验,见 CF_INSPECTION_KEYS),而列表行看不出自定义字段改动
    //   ⇒ 每轮额外做一次「近 CF_REFRESH_WINDOW_DAYS 天改动」的窗口复核(指纹加当日戳,每天至多重取一次)
    cfRefresh: true,
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.model, r.parent_number, r.modify_time].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d, ctx) {
      const costWay = { 1: '移动平均', 2: '加权平均', 3: '先进先出' }[String(d.cost_method || '')] || '移动平均';
      const attr = [d.is_batch === true && '批次管理', d.is_serial === true && '序列号管理'].filter(Boolean).join('/') || null;
      const pe = (d.price_entity || [])[0] || {};                       // 商品价格(取首行)
      const labels = (d.mul_label || []).map((x) => x && x.name).filter(Boolean).join('/') || null; // 商品标签
      return { 存货编码: str(d.number), 存货名称: str(d.name), 规格型号: str(d.model),
        所属类别: (ctx.matgrpNameById && ctx.matgrpNameById.get(String(d.parent_id))) || str(d.parent_name) || str(d.parent_number) || '',
        计价方式: costWay, 品牌: null, 计量单位: str(d.base_unit_name), 属性: attr, 条形码: str(d.barcode),
        建档日期: (str(d.create_time) || '').slice(0, 10) || null,
        停用: d.enable !== '1', 状态: d.enable === '1' ? '启用' : '停用',
        是否检验: str(d.check_type) === '1' ? 1 : 0, 数据来源: '金蝶同步', ERP更新时间: str(d.modify_time) || nowLocal(),
        // 按接口实测补齐(①档)
        备注: str(d.remark), 助记码: str(d.help_code), 产地: str(d.producing_pace), 商品类型: str(d.check_type),
        来料检验: cfInspection(d),
        是否可销售: d.is_sale === true, 是否可采购: d.is_purchase === true,
        是否启用称重: d.is_weight === true, 是否序列号管理: d.is_serial === true, 是否批次管理: d.is_batch === true,
        是否为子件: d.is_subpart === true, 是否为组件: d.is_assembly === true,
        是否多单位: d.is_multi_unit === true, 辅助单位: str(d.aux_unit_name), 辅助单位编码: str(d.aux_unit_number),
        是否启用保质期: d.is_kf_period === true, 保质期: num(d.kf_period), 保质期单位: str(d.kf_period_type),
        预警天数: num(d.alarm_day), 是否启用辅助属性: d.is_asst_attr === true, 库存管理方式: str(d.inv_mgr_type),
        最低库存: num(d.min_inventory_qty), 最高库存: num(d.max_inventory_qty), 预警库存: num(d.sec_inventory_qty),
        销项税率: num(d.tax_rate), 进项税率: num(d.in_tax_rate),
        生产许可证: str(d.pro_license), 注册证号: str(d.refistration_number),
        毛重: num(d.gross_weight), 净重: num(d.net_weight), 长: num(d.length), 宽: num(d.wide), 高: num(d.high), 体积: num(d.volume),
        可用库存: num(d.qty_inv), 即时库存: num(d.valid_qty), 最小包装量: num(d.min_package_qty),
        默认生产车间编码: str(d.product_department_number), 是否倒冲领料: d.is_backflushed === true,
        倒冲仓库名称: str(d.backflushed_stock_name), 倒冲仓库编码: str(d.backflushed_stock_number), 倒冲仓位名称: str(d.backflushed_space_name),
        商品标签: labels, 参考成本: num(pe.price_cost_price),
        品牌: str(d.brand_name), 品牌编码: str(d.brand_number), 默认仓库: str(d.stock_name), 默认仓库编码: str(d.stock_number),
        基本单位编码: str(d.base_unit_number), 是否自制: d.is_self_restraint === true,
        多单位: (d.units || []).map((x) => (x && (x.unit_name || x.name)) || '').filter(Boolean).join('/') || null,
        图片链接: str(d.url),
        采购价: num(pe.price_purchase_price), 零售价: num(pe.price_retail_price), 批发价: num(pe.price_trade_price),
        配送价: num(pe.price_distribution_price), 最低销售价: num(pe.price_min_sales_price), 最高采购价: num(pe.price_max_purchase_price),
        最近采购价: num(pe.price_near_pur_price), 最近销售价: num(pe.price_near_sal_price),
        最近含税采购价: num(pe.price_near_pur_tax_price), 最近含税销售价: num(pe.price_near_sal_tax_price),
        最近采购入库成本: num(pe.price_near_pur_unit_cost), 最近成交供应商: str(pe.price_near_supplier),
        委外价: num(pe.price_outsourceprice), 价格单位: str(pe.price_unit_name),
        __cancel: 'N' };
    },
  },
  {
    code: 'BD_CUSTOMER', label: '客户', archive: true,
    listPath: '/jdy/v2/bd/customer', detailPath: '/jdy/v2/bd/customer_detail',
    table: 'dm_kh', codeCol: 'dm',
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.group_name, r.c_level_name, r.saler_name, r.remark].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d) {
      // 敏感字段解密落库(官方《隐私数据解密》:AES-256-CBC,密钥=clientSecret,IV 固定)
      const ct = (d.bomentity || [])[0] || {};
      const g = String(ct.gender);
      return { dm: str(d.number), mc: str(d.name), khlb: str(d.group_name), khjb: str(d.c_level_name),
        addr: dec(d.addr), tel: dec(ct.phone) || dec(ct.mobile), email: dec(ct.email), lxr: str(ct.contact_person), ywman: str(d.saler_name),
        sui_no: str(d.taxpayer_no), bank: str(d.bank), bank_no: dec(d.bank_account), bz: str(d.remark), comm: '',
        联系人手机: dec(ct.mobile), 联系人座机: dec(ct.phone), 联系人邮箱: dec(ct.email),
        联系人生日: dec(ct.birthday), 联系人QQ: dec(ct.qq), 联系人微信: dec(ct.wechat), 联系人地址: dec(ct.contact_address),
        收票邮箱: dec(d.invoice_email), 收票手机号: dec(d.invoice_phone), 开户地址: dec(d.account_open_addr),
        客户分类编码: str(d.group_number), 价格等级编码: str(d.c_level_number), 业务员编码: str(d.saler_number),
        结算客户: str(d.settle_customer_name), 结算客户编码: str(d.settle_customer_number),
        部门: str(d.sale_dept_name), 部门编码: str(d.sale_dept_number),
        增值税税率: num(d.rate), 开票名称: str(d.invoice_name), 发票类型: str(d.invoice_type),
        国家编码: str(d.country_number), 省份编码: str(d.province_number), 城市编码: str(d.city_number), 区县编码: str(d.district_number),
        gj: str(d.country_name), sheng: str(d.province_name), shi: str(d.city_name), qu: str(d.district_name), // 旧列(拼音)承载国家/省/市/区
        结算期限: str(d.setting_term_name), 结算期限编码: str(d.setting_term_number),
        自动抵扣预收款: d.deduct === true, 信用额度: num(d.credit_limit),
        创建人: str(d.creater_field_name), 创建时间: str(d.create_time), 修改时间: str(d.modify_time),
        联系人性别: g === '1' ? '男' : g === '0' ? '女' : null, 首要联系人: ct.is_default_linkman === true,
        __cancel: d.enable === '1' ? 'N' : 'Y' }; // dm_kh 无停用列,停用走 asp_cancel(指引 §四.5)
    },
  },
  {
    code: 'BD_SUPPLIER', label: '供应商', archive: true,
    listPath: '/jdy/v2/bd/supplier', detailPath: '/jdy/v2/bd/supplier_detail',
    table: 'dm_gf', codeCol: 'dm',
    fingerprintOf: (r) => [r.number, r.name, r.enable, r.group_name, r.saler_name, r.remark].map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapArchive(d) {
      const acc = (d.account_entity || [])[0] || {};
      const ct = (d.bom_entity || [])[0] || {};
      return { dm: str(d.number), mc: str(d.name), gysfl: str(d.group_name), 供应商分类编码: str(d.group_number),
        addr: dec(ct.contact_address), tel: dec(ct.phone) || dec(ct.mobile), 联系人: str(ct.contact_person),
        ywman: str(d.saler_name), sui_no: str(d.taxpayer_no),
        bank: str(d.bank) || str(acc.income_bank_name), bank_no: dec(d.bank_account) || dec(acc.income_acc_no), bz: str(d.remark),
        供应商联系人手机: dec(ct.mobile), 供应商联系人座机: dec(ct.phone), 供应商联系人邮箱: dec(ct.email), 供应商联系人地址: dec(ct.contact_address),
        增值税税率: num(d.rate), 开票名称: str(d.invoice_name), 开户地址: dec(d.account_open_addr),
        采购员部门: str(d.sale_dept_name), 自动抵扣预收款: d.deduct === true,
        __cancel: d.enable === '1' ? 'N' : 'Y' };
    },
  },

  // ══════════ 订单(头+行) ══════════
  {
    code: 'SO_ORDER', label: '销售订单',
    listPath: '/jdy/v2/scm/sal_order',
    detailPath: '/jdy/v2/scm/sal_order_detail',
    headTable: 'bd_so_order', lineTable: 'bl_so_order',
    // 明细行的「物料」列在本表叫 存货编码(upsertLines 用它给没有行号的老行做行键,2026-11-16)
    lineCodeCol: '存货编码',
    fingerprintOf: (r) => [r.bill_status, r.bill_close_state, r.bill_date, r.customer_name,
      r.customer_number, r.dept_name, r.emp_name, r.total_amount, r.io_status, r.real_io_status]
      .map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapHead(d, ctx) {
      const dates = (d.material_entity || []).map((m) => m.delivery_date).filter(Boolean).sort();
      return {
        单据编号: str(d.bill_no), 单据日期: str(d.bill_date),
        客户: str(d.customer_name), 客户编码: str(d.customer_number), 结算客户: str(d.settle_customer_number),
        部门: str(d.dept_name), 部门负责人: null, 业务员: str(d.emp_name), 项目: null,
        币种: (ctx && ctx.currencyNameById && ctx.currencyNameById.get(String(d.currency_id))) || null, // 币别档案 id→名称解析
        汇率: num(d.exchange_rate), 结算期限: str(d.setting_term_name),
        预计交货日期: dates[0] || null, 联系人: str(d.contact_linkman), 备注: str(d.remark),
        单据状态: d.bill_status === 'C' ? '已审核' : '草稿',
        审核人: str(d.auditor_name), 审核时间: str(d.audit_time),
      };
    },
    mapLines(d) {
      return (d.material_entity || []).map((m) => ({
        单据编号: str(d.bill_no), 品牌: null,
        // 销售订单行号(2026-09-27,对齐采购订单先例):金蝶分录 seq,从 1 连续——
        // 订单结转页展示;转工单时作为工单行号 plang.pl_xc 同值下传(bl_so_order.行号)
        行号: num(m.seq),
        存货名称: str(m.material_name), 存货编码: str(m.material_number), 规格型号: str(m.material_model),
        数量: num(m.qty), 销售单位: str(m.unit_name) || str(m.unit_number),
        单价: num(m.price), '税率%': num(m.cess), 含税单价: num(m.tax_price),
        金额: num(m.amount), 含税金额: num(m.all_amount), 折扣金额: num(m.dis_amount),
        预计交货日期: str(m.delivery_date), 现存量: num(m.inv_qty), 备注: str(m.comment),
      }));
    },
  },
  {
    code: 'PU_ORDER', label: '采购订单',
    listPath: '/jdy/v2/scm/pur_order',
    detailPath: '/jdy/v2/scm/pur_order_detail',
    headTable: 'bd_pu_order', lineTable: 'bl_pu_order',
    // 明细行的「物料」列(upsertLines 行键兜底用;本表即 物料编码)
    lineCodeCol: '物料编码',
    // 采购列表行无金额字段,指纹以供应商/执行状态/备注等组合
    fingerprintOf: (r) => [r.bill_status, r.bill_close_state, r.bill_date, r.supplier_name,
      r.supplier_number, r.emp_name, r.io_status, r.real_io_status, r.remark]
      .map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapHead(d, ctx) {
      const dates = (d.material_entity || []).map((m) => m.delivery_date).filter(Boolean).sort();
      return {
        单据编号: str(d.bill_no), 单据日期: str(d.bill_date),
        供应商: str(d.supplier_name), 供应商编码: str(d.supplier_number),
        // 币种:优先按币别档案 id→名称解析,解析不到退回人民币(本地列 NOT NULL)
        币种: (ctx && ctx.currencyNameById && ctx.currencyNameById.get(String(d.currency_id))) || '人民币',
        汇率: num(d.exchange_rate) ?? 1, 到货地址: null, 结算期限: str(d.setting_term_name),
        交货日期: dates[0] || null, 发货状态: null, 合同号: null, 订金金额: null, 付款方式: null,
        数据来源: '金蝶同步', 备注: str(d.remark),
        单据状态: d.bill_status === 'C' ? '已审核' : '草稿',
        审核人: str(d.auditor_name), 审核时间: str(d.audit_time),
      };
    },
    mapLines(d) {
      return (d.material_entity || []).map((m) => ({
        单据编号: str(d.bill_no),
        // 采购订单行号(2026-09-20):金蝶分录 seq —— 采购链(暂收→检验→入库)逐站下传,
        // 采购入库 转ERP 时作为金蝶源单关联 src_seq 推回;列 bl_pu_order.行号 非空约束无
        行号: num(m.seq),
        // 本地列 NOT NULL:物料/单位/数量/单价 缺失时兜底空串/0
        物料编码: str(m.material_number) || '', 物料名称: str(m.material_name) || '', 规格型号: str(m.material_model),
        单位: str(m.unit_name) || str(m.unit_number) || '', 数量: num(m.qty) ?? 0,
        单价: num(m.price) ?? 0, 金额: num(m.amount), '税率%': num(m.cess),
        含税单价: num(m.tax_price), 含税金额: num(m.all_amount),
        数量2: num(m.aux_qty), 计量单位2: str(m.aux_unit_name), 仓库: str(m.stock_name),
        '折扣%': num(m.dis_rate), 折扣金额: num(m.dis_amount),
        预计到货日期: str(m.delivery_date), 现存量: num(m.inv_qty), 现存量说明: null, 备注: str(m.comment),
      }));
    },
  },

  // ══════════ 销售出库单(2026-11-28 接入同步) ══════════
  // 用户口径:「现在需要同步下拉销售出库单,并且销售出库要打印报表,需求是分批次号的明细,
  //   根据同一物料成一行来打印。」⇒ 金蝶 `sal_out_bound` **整单 + 明细批号**落进现役面板表
  //   (bd_sale_out / bl_sale_out),不为它另建镜像表;出货单打印见 frontend/src/business/shipNote.js。
  // 背景数字(docs/development/MES与金蝶出入库对照.md):金蝶已审核 5,475 张 vs MES 455 张(8.3%),
  //   2026-10-14 之后 MES 侧几乎空转(11 月 0 张)⇒ 出货单没有数据可打,故必须补这条同步。
  // 🔴 四条口径(改动前必读 docs/development/销售出库单同步与出货单打印-20261128.md):
  //   ① **不动库存**:本路径直接写单据表、不经过审核动作,`kucun` 一列都不碰
  //      (库存数量真源仍是金蝶现存量覆盖,见 AGENTS §2.4)。
  //   ② `是否已转ERP='是' + ERP单号=bill_no`:这些单据本来就活在金蝶里;不打这个标就会绕过
  //      KingdeePushService 开头的「是否已转ERP」守卫(行 276)⇒ 现场点一次转ERP 就多一张出库单。
  //   ③ 行键 = 金蝶分录 `seq`(upsertLines 按「单据编号 + 行号」合并,保住行 identity id);
  //      老单没有行号时按「存货编码 + 同物料第几次出现」兜底。
  //   ④ 金蝶「批号」对无批次商品一律是占位值 `PC0000` ⇒ 出货单备注列必须滤掉它(见 shipNote.js),
  //      否则纸上会印出一堆 PC0000。
  {
    code: 'SALE_OUT', label: '销售出库单',
    listPath: '/jdy/v2/scm/sal_out_bound',
    detailPath: '/jdy/v2/scm/sal_out_bound_detail',
    headTable: 'bd_sale_out', lineTable: 'bl_sale_out',
    lineCodeCol: '存货编码',
    // 列表级指纹:金蝶列表只回 18 个表头键(实测 id/bill_no/bill_date/bill_status/settle_status/
    //   delivery_status/customer_*/emp_name/total_amount/material_qty/material_group/ivc_status…),
    //   **没有明细、没有修改时间** ⇒ 明细变化靠下面的「每日复核日戳」兜底(与订单同一套机制)。
    fingerprintOf: (r) => [r.bill_status, r.settle_status, r.delivery_status, r.ivc_status,
      r.bill_date, r.bill_no, r.customer_number, r.emp_name, r.total_amount, r.material_qty]
      .map((v) => (v === undefined || v === null ? '' : String(v))).join('|'),
    mapHead(d) {
      const head = {
        // ⚠ 单据编号必须是**第一个键**:upsertDoc 用 @p0 定位「外部数据ID 为空 + 单据编号相同」的
        //   MES 自建单并把它收编(2026-10-14 之前 MES 开过 455 张,单号与金蝶同一套 XSCK-…)。
        单据编号: str(d.bill_no),
        单据日期: str(d.bill_date),
        客户: str(d.customer_name), 客户编码: str(d.customer_number),
        结算客户: str(d.settle_customer_name),
        经手人: str(d.emp_name), 部门: str(d.dept_name),
        单据状态: d.bill_status === 'C' ? '已审核' : '草稿',
        审核人: str(d.auditor_name), 审核时间: str(d.audit_time),
        // 物理列名是「业务类型」(面板 label 是「出库类别」);这里必须用物理列名 ——
        // keepKnownCols 只认物理列名,写 label 会被丢弃,然后自动映射的 null 就会撞 NOT NULL。
        业务类型: saleOutTypeOf(d.trans_type),
        // 见上面 ②:金蝶侧已存在 ⇒ 标记已转ERP,挡住二次推送
        是否已转ERP: '是', ERP单号: str(d.bill_no),
      };
      // 表头「销售订单号」(2026-11-30 补):金蝶 sal_out_bound **表头没有**这个字段,源单只挂在
      //   明细行 src_bill_no 上 ⇒ 以前表头恒空,用户报「下拉的销售出库单为什么没有关联销售订单号」。
      //   口径(用户原文「多订单号只保留一个订单剩下…省略,但是模糊搜索对省略的订单号也能搜索」):
      //   取该单**行序最前**的那张订单号;一行多单时追加 `…` 省略。明细行 源单编号 一字不动,
      //   完整订单号照样搜得到 —— 后端 keyword 对明细列走 EXISTS(含隐藏列 源单编号),见
      //   QueryService.appendDocFilters。
      //   ⚠ 算不出来时**不要写这个键**:upsertDoc 是整列 UPDATE,写 null 会把 MES 生单自己带过来的
      //     销售订单号洗掉(那些单的行上没有 src_bill_no)。
      const soNo = saleOutOrderNo(d);
      if (soNo) head.销售订单号 = soNo;
      return head;
    },
    mapLines(d) {
      return (d.material_entity || []).map((m) => ({
        单据编号: str(d.bill_no),
        行号: num(m.seq),
        存货编码: str(m.material_number), 存货名称: str(m.material_name),
        规格型号: str(m.material_model),
        计量单位: str(m.unit_name) || str(m.unit_number),
        数量: num(m.qty) ?? 0,
        // 批次号:金蝶键叫 batch_no,MES 物理列叫 批号(label=批次号)
        批号: str(m.batch_no),
        仓库: str(m.stock_name),
        售价: num(m.price), 含税售价: num(m.tax_price),
        销售金额: num(m.amount), 含税销售金额: num(m.all_amount),
        '税率%': num(m.cess), 现存量: num(m.inv_qty),
        // 源单编号/源单行号 = 销售订单号/行号(出货单的「订单编号」列就取它)
        源单编号: str(m.src_bill_no), 源单行号: num(m.src_seq),
        备注: str(m.comment),
      }));
    },
  },
];

/**
 * 销售出库单表头「销售订单号」取值(2026-11-30)。
 *
 * 金蝶 `sal_out_bound` 的**表头没有订单号字段**,源单只挂在明细行(`src_bill_no` / `src_seq`)
 * ⇒ 同步只落行级 源单编号,表头那一列恒空(下拉/左栏「销售订单号」一片空白)。
 * 用户口径(2026-11-30):「多订单号只保留一个订单剩下…省略,但是模糊搜索对省略的订单号也能搜索」
 *   ⇒ 取**行序最前**的一张(有 seq 按 seq,缺失保持接口顺序),一单多单时追加 `…`。
 * 返回 null = 该单没有任何源销售订单(金蝶里本来手工开单,属事实,不是漏同步)。
 * ⚠ 省略号只是**表头展示**;明细行 源单编号 保留完整单号,后端 keyword 对明细列走 EXISTS,
 *   所以被省略的那几张订单号照样搜得到(见 QueryService.appendDocFilters)。
 */
function saleOutOrderNo(d) {
  const rows = [...(d.material_entity || [])]
    .sort((a, b) => (num(a.seq) ?? Number.MAX_SAFE_INTEGER) - (num(b.seq) ?? Number.MAX_SAFE_INTEGER));
  const seen = [];
  for (const m of rows) {
    const no = str(m.src_bill_no);
    if (no && !seen.includes(no)) seen.push(no);
  }
  if (!seen.length) return null;
  return seen.length > 1 ? seen[0] + '…' : seen[0];
}

// ---------- 基础 ----------
const readText = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const str = (v) => (v === undefined || v === null || v === '' ? null : String(v));
const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
/**
 * 列表行 + 详情合并:两者字段集不同(实测供应商列表有 bank/rate/invoice_name 而详情没有,
 * 商品列表有 brand_name/stock_name 而详情没有)。规则:列表打底,详情非空值覆盖;
 * 详情为空/null 的键保留列表值(避免详情把列表已有值清空)。
 */
const mergeListDetail = (listRow, detail) => {
  const out = { ...(listRow || {}) };
  for (const [k, v] of Object.entries(detail || {})) {
    const empty = v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
    if (empty && k in out) continue;
    out[k] = v;
  }
  return out;
};
// 2026-09-28 修:toISOString() 是 UTC,asp_time1 落库少 8 小时(服务器实测 15:52 显示成 07:52,
// 曾被误读成"上午部署前的旧数据")。改为按本地时区偏移折算后再取 ISO 形状。
const nowLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' '); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 日志:控制台 + logs/sync-YYYY-MM-DD.log(按日轮转,规范要求保留至少一年)
let logger = null;
const log = (msg) => {
  if (logger) return logger.log(msg);
  const line = `[${new Date().toISOString().replace('T', ' ').slice(0, 19)}] ${msg}`;
  console.log(line);
};

/** 进程是否存活(判断锁归属者是否还在运行) */
function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/**
 * 跨进程互斥锁:锁文件记录持有者 PID。
 * 持有者进程仍存活 → 让行(无论运行多久,长跑初始化不会被误判过期);
 * 持有者已退出 或 锁文件损坏且超龄 → 接管。
 */
function acquireLock() {
  const lock = join(HERE, 'sync.lock');
  try {
    if (existsSync(lock)) {
      const owner = Number(readText(lock).trim());
      const age = Date.now() - statSync(lock).mtimeMs;
      if (owner && owner !== process.pid && pidAlive(owner)) {
        log(`另一同步实例运行中(PID ${owner}),本次跳过`);
        return false;
      }
      if (!owner && age < 10 * 60000) {
        log('锁文件存在且未超龄,本次跳过');
        return false;
      }
      log(`接管过期锁(原持有者 PID ${owner || '未知'} 已退出)`);
    }
  } catch { /* 锁文件异常则视为无锁 */ }
  writeFileSync(lock, String(process.pid), 'utf8');
  return true;
}
/** 仅释放自己的锁(避免误删其他实例的锁) */
function releaseLock() {
  try {
    const lock = join(HERE, 'sync.lock');
    if (existsSync(lock) && Number(readText(lock).trim()) === process.pid) unlinkSync(lock);
  } catch { /* 忽略 */ }
}

/** 通用参数类型推断:null→nvarchar,布尔→bit(档案 是否默认/是否叶子节点/停用),数字→decimal(18,4),其余→nvarchar */function inferType(value) {
  if (typeof value === 'boolean') return { type: 'bit' };
  if (typeof value === 'number') return { type: 'decimal', precision: 18, scale: 4 };
  return { type: 'nvarchar', length: 500 };
}
/** 生成参数化 SQL 片段:返回 { sql:@pN 占位, inputs:[[name,type,value]...] } */
function paramify(req, mssql, entries) {
  const inputs = [];
  const names = entries.map(([col, val]) => {
    const p = `p${inputs.length}`;
    const t = inferType(val);
    if (t.type === 'decimal') req.input(p, mssql.Decimal(t.precision, t.scale), val);
    else if (t.type === 'bit') req.input(p, mssql.Bit, val);
    else req.input(p, mssql.NVarChar(t.length), val);
    inputs.push(col);
    return `@${p}`;
  });
  return { names, inputs };
}

/**
 * 明细行落库:**按(单据编号 + 行号)合并,保住行 identity id**(2026-11-16 根治「行 id 漂移」)。
 *
 * 【为什么必须改】
 *   旧实现是「整单 DELETE + 逐行 INSERT」,每写一次,该单明细行就拿一批**全新的 identity id**。
 *   而 MES 的行级占用/打印记录全靠 id 认行:
 *     · `form_flow_link.source_line_key = {单据编号}#{行id}` —— 采购链(暂收/检验/退回/入库)的已送量;
 *     · `bl_pu_label.采购订单行id` —— 材料码打印记录(已打印隔离行)。
 *   而金蝶 5 分钟一轮,订单的列表级指纹(审核状态/执行状态/到货状态/备注…)一变就重写明细
 *   ⇒ 行 id 全变 ⇒ 下游单据「认不出原来那行」。2026-11-16 实测一天之内:
 *     · 分批送料弹窗报「送料行不存在或已失效:YJ-20261111-06#11039」(行 id 已从 11035..11043 变成 11103..11111);
 *     · 417 条暂收占用 + 5 条采购入库占用指向已删行 → 已送量归零、可送上限虚高(有重复送料风险);
 *     · 24 条材料码记录的 采购订单行id 失效 → 已打印隔离行整片消失。
 *
 * 【做法:行键 = 金蝶分录 seq(本表 `行号` 列),没有 seq 时退回「物料 + 同物料出现序号」】
 *   seq 在 ERP 里就是分录身份(转 ERP 的 src_seq 也用它),改数量/改交期/审核/入库进度都不会变:
 *     · 同一 行键 的旧行  → UPDATE(保留 id;不动 asp_time1,只盖 asp_user1/asp_time2);
 *     · ERP 新增的行      → INSERT(拿新 id);
 *     · ERP 已删除的行    → 硬删(与旧行为一致);若其上还挂着 ACTIVE 占用,打 ⚠ 日志留痕(能人工复核)。
 *   行号缺失的老单(2026-09-27 之前的销售订单行、本地研发库的存量)用
 *   `物料编码 + 该物料在本单的第几次出现` 当键 —— 它对"改了数量/改了交期/别的物料增删行"同样稳定。
 *   两个键都算不出来(没有行号也没有物料编码)或库内同键重复 ⇒ 退回旧的「整单删插」并**告警**,
 *   宁可保住与 ERP 的一致性,也不拿重复的键去覆盖错的 id。
 *
 * @returns {Promise<{ins:number, upd:number, del:number, mode:'merge'|'replace'}>}
 */
export async function upsertLines(doc, tx, mssql, docNo, lines, log = () => {}) {
  const table = doc.lineTable;
  const now = nowLocal();
  const codeCol = doc.lineCodeCol || '物料编码';
  // 行号归一:库里的 行号 可能是 nvarchar("1.0000",采购订单)或 int("1",销售订单),
  // 接口给的是数字 1 ⇒ 必须按**数值**比,否则每一行都被当成新行、退化成整单删插(id 照样全变)。
  const seqKey = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v).trim();
    if (s === '') return '';
    const n = Number(s);
    return Number.isFinite(n) ? String(n) : s;
  };
  /** 行键:优先 行号;没有行号时用「物料 + 同物料出现序号」(按出现顺序,与 ERP 分录顺序一致) */
  const keysOf = (list, seqOf, codeOf) => {
    const occ = new Map();
    return list.map((v) => {
      const s = seqKey(seqOf(v));
      if (s) return `s:${s}`;
      const c = String(codeOf(v) ?? '').trim();
      if (!c) return '';
      const k = (occ.get(c) || 0) + 1;
      occ.set(c, k);
      return `m:${c}#${k}`;
    });
  };
  // ① 旧行:id ↔ 行键(含已软删的行:同一行键回来时复活**原来那个 id**,不新开一行)
  const rq = new mssql.Request(tx);
  rq.input('docNo', mssql.NVarChar(100), docNo);
  const oldRows = (await rq.query(
    `SELECT id, CAST(t.[行号] AS nvarchar(50)) AS seq, t.[${codeCol}] AS code
       FROM ${table} t WHERE t.[单据编号]=@docNo ORDER BY t.id`
  )).recordset;
  const oldKeys = keysOf(oldRows, (r) => r.seq, (r) => r.code);
  const oldByKey = new Map();
  let oldDup = false;
  for (let i = 0; i < oldRows.length; i++) {
    const k = oldKeys[i];
    if (!k) continue;                       // 老数据既无行号也无物料:不参与映射(按"已删除"处理)
    if (oldByKey.has(k)) { oldDup = true; continue; }
    oldByKey.set(k, oldRows[i].id);
  }
  // ② 新行的行键必须都算得出来且不重复,否则不合并
  const newKeys = keysOf(lines, (l) => l['行号'], (l) => l[codeCol]);
  const keyOk = lines.length > 0 && newKeys.every((k) => k !== '') && new Set(newKeys).size === newKeys.length;
  const mode = keyOk && !oldDup ? 'merge' : 'replace';

  if (mode === 'replace') {
    if (lines.length > 0 && !keyOk) {
      log(`⚠ 【${doc.label}】${docNo} 明细行键缺失/重复,按旧方式(整单删插)重写 ⇒ 行 id 会变`);
    } else if (oldDup) {
      log(`⚠ 【${doc.label}】${docNo} 库内旧行键重复,无法合并,按旧方式重写 ⇒ 行 id 会变`);
    }
    const dr = new mssql.Request(tx);
    dr.input('docNo2', mssql.NVarChar(100), docNo);
    await dr.query(`DELETE FROM ${table} WHERE 单据编号=@docNo2`);
    for (const l of lines) {
      const lr = new mssql.Request(tx);
      const entries = Object.entries(l).map(([col, val]) => [`[${col}]`, val]);
      const { names: ln } = paramify(lr, mssql, entries);
      lr.input('l_now', mssql.NVarChar(30), now);
      await lr.query(`INSERT INTO ${table} (${entries.map(([c]) => c).join(', ')}, asp_user1, asp_time1, asp_cancel)
        VALUES (${ln.join(', ')}, N'jdy-sync', @l_now, N'N')`);
    }
    return { ins: lines.length, upd: 0, del: oldRows.length, mode };
  }

  // ③ 合并:同行键 → UPDATE 保 id;新行键 → INSERT
  let ins = 0, upd = 0;
  const keptIds = new Set();
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const oldId = oldByKey.get(newKeys[i]);
    const lr = new mssql.Request(tx);
    const entries = Object.entries(l).map(([col, val]) => [`[${col}]`, val]);
    const { names } = paramify(lr, mssql, entries);
    lr.input('l_now', mssql.NVarChar(30), now);
    if (oldId) {
      lr.input('l_id', mssql.Int, oldId);
      const set = entries.map(([col], k) => `${col}=${names[k]}`).join(', ');
      await lr.query(`UPDATE ${table} SET ${set}, asp_user1=N'jdy-sync', asp_user2=N'jdy-sync',
        asp_time2=@l_now, asp_cancel=N'N' WHERE id=@l_id`);
      keptIds.add(oldId);
      upd++;
    } else {
      await lr.query(`INSERT INTO ${table} (${entries.map(([c]) => c).join(', ')}, asp_user1, asp_time1, asp_cancel)
        VALUES (${names.join(', ')}, N'jdy-sync', @l_now, N'N')`);
      ins++;
    }
  }
  // ④ ERP 已删掉的行:硬删;先查它上面有没有 ACTIVE 占用,有就留痕(这类下游单据会随之失去来源行)
  const orphanIds = oldRows.map((r) => r.id).filter((id) => !keptIds.has(id));
  let del = 0;
  if (orphanIds.length) {
    try {
      const ck = new mssql.Request(tx);
      ck.input('pcode', mssql.NVarChar(50), doc.code);
      ck.input('pno', mssql.NVarChar(100), docNo);
      const keys = orphanIds.map((id) => `${docNo}#${id}`);
      const inList = keys.map((_, i) => `@k${i}`).join(',');
      keys.forEach((k, i) => ck.input(`k${i}`, mssql.NVarChar(200), k));
      const used = (await ck.query(
        `SELECT COUNT(*) AS n FROM form_flow_link WHERE source_panel_code=@pcode AND source_form_no=@pno
           AND link_status='ACTIVE' AND source_line_key IN (${inList})`)).recordset[0];
      if (used && Number(used.n) > 0) {
        log(`⚠ 【${doc.label}】${docNo} 金蝶删除了 ${orphanIds.length} 行明细,其上有 ${used.n} 条下游占用随之失效(需人工核对)`);
      }
    } catch { /* form_flow_link 不存在时忽略(与其它容错口径一致) */ }
    const dl = new mssql.Request(tx);
    dl.input('docNo3', mssql.NVarChar(100), docNo);
    orphanIds.forEach((id, i) => dl.input(`d${i}`, mssql.Int, id));
    await dl.query(`DELETE FROM ${table} WHERE 单据编号=@docNo3 AND id IN (${orphanIds.map((_, i) => `@d${i}`).join(',')})`);
    del = orphanIds.length;
  }
  return { ins, upd, del, mode };
}

/**
 * 表上**真实存在**的列名集合(按表缓存;查不到/表不存在 ⇒ 返回 null = 不过滤,保持历史行为)。
 *
 * 【为什么需要】`kingdee-extra-fields.mjs` 的自动映射表是「金蝶接口键 → 面板字段标签」生成的,
 * 而**标签 ≠ 物理列名**。实测(2026-11-28)销售出库单行表被自动映射了一个不存在的列「仓库名称」
 * (真列叫 仓库名称_sp_name)—— 这类列一旦进 INSERT/UPDATE,整张单的写入会以「列名无效」失败,
 * 表现是**整类同步 0 行 + 每张单一条报错**,而源码与面板两头看都对。
 * ⇒ 写库前按物理列过滤一次,丢弃的列**逐类型告警一次**(不静默吞掉)。
 */
const TABLE_COLS_CACHE = new Map();
async function tableColumns(mssql, pool, table) {
  if (TABLE_COLS_CACHE.has(table)) return TABLE_COLS_CACHE.get(table);
  let set = null;
  try {
    const rs = await new mssql.Request(pool).query(
      `SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'${table}')`);
    set = new Set(rs.recordset.map((r) => String(r.name)));
    if (!set.size) set = null;
  } catch {
    set = null;
  }
  TABLE_COLS_CACHE.set(table, set);
  return set;
}
/** 只保留表上存在的列(`__` 前缀的元数据键原样留给 upsertDoc 自己处理) */
function keepKnownCols(obj, cols, dropped) {
  if (!cols) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('__') || cols.has(k)) out[k] = v;
    else if (dropped && !dropped.has(k)) dropped.add(k);
  }
  return out;
}

/** 单据落库(通用):头表 upsert + 行表按行号合并 + 审核状态镜像,单事务 */
async function upsertDoc(doc, mssql, pool, head, lines, fp) {
  const tx = new mssql.Transaction(pool);
  await tx.begin();
  try {
    const r = new mssql.Request(tx);
    // 头表参数:仅业务列(剔除 元数据__前缀列 与 外部数据ID,它们由核心统一管理)
    const headEntries = Object.entries(head)
      .filter(([col]) => !col.startsWith('__') && col !== '外部数据ID')
      .map(([col, val]) => [ `[${col}]`, val ]);
    const setPairs = headEntries.map(([col], i) => `${col}=@p${i}`);
    const insCols = headEntries.map(([col]) => col);
    // 元数据参数从 headEntries.length 起编号
    const base = headEntries.length;
    headEntries.push(['@__ctime', head.__创建时间], ['@__extid', head.外部数据ID], ['@__fp', fp], ['@__now', nowLocal()]);
    const { names } = paramify(r, mssql, headEntries);
    await r.query(`
      UPDATE ${doc.headTable} SET
        ${setPairs.join(', ')},
        asp_user1=N'jdy-sync', asp_time1=COALESCE(@p${base}, asp_time1), asp_cancel=N'N',
        外部数据ID=@p${base + 1}, 外部指纹=@p${base + 2}
      WHERE 外部数据ID=@p${base + 1} OR (外部数据ID IS NULL AND 单据编号=@p0);
      IF @@ROWCOUNT = 0
        INSERT INTO ${doc.headTable} (${insCols.join(', ')}, asp_user1, asp_time1, asp_cancel, 外部数据ID, 外部单据号, 外部指纹)
        VALUES (${names.slice(0, base).join(', ')}, N'jdy-sync', COALESCE(@p${base}, @p${base + 3}), N'N', @p${base + 1}, @p0, @p${base + 2});`);
    // 审核状态镜像(工作流注册表)
    r.input('m_shr', mssql.NVarChar(50), head.单据状态 === '已审核' ? (head.审核人 || N_SYNC_USER) : null);
    r.input('m_shsj', mssql.NVarChar(30), head.单据状态 === '已审核' ? head.审核时间 : null);
    // 金蝶关闭状态原值(方案 A,2026-09-20):S→MES 已完成,H→MES 已中止;未关闭为 NULL。
    // 注意**不再写 stopped**:stopped 是 MES 自己的「中止」动作(带 stop_by 留痕),
    // 由同步覆盖会导致"用户点的中止被下次同步洗掉"(改造前实测 1755 张已中止单 stop_by 全空)。
    r.input('m_close', mssql.NVarChar(1), head.__关闭状态 ?? null);
    await r.query(`
      MERGE yj_doc_status AS t USING (VALUES (N'${doc.code}', @p0)) AS s(panel_code, doc_no)
      ON t.panel_code = s.panel_code AND t.doc_no = s.doc_no
      WHEN MATCHED THEN UPDATE SET
        shr = @m_shr, shsj = @m_shsj, canceled = N'N', erp_close_state = @m_close, pending = N'N', update_at = GETDATE()
      WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, shr, shsj, canceled, stopped, erp_close_state, pending, update_at)
        VALUES (s.panel_code, s.doc_no, @m_shr, @m_shsj, N'N', N'N', @m_close, N'N', GETDATE());`);
    // 行表(2026-11-16):按(单据编号 + 行号)合并,**保留行 id** —— 见 upsertLines 头注。
    // 旧实现是"整单删插",每次同步都换一批新 id,下游占用/材料码就认不出原来那行。
    const st = await upsertLines(doc, tx, mssql, head.单据编号, lines, log);
    if (st.mode === 'merge' && (st.ins || st.del)) {
      log(`【${doc.label}】${head.单据编号} 明细:更新 ${st.upd} 行(保 id)/ 新增 ${st.ins} 行 / 删除 ${st.del} 行`);
    }
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

/** 档案落库(指引 §四.2):单表 upsert,无行表/无 yj_doc_status;WHERE=外部数据ID 或 空锚点+编码列 */
export async function upsertArchive(doc, mssql, pool, mapped, fp) {
  const tx = new mssql.Transaction(pool);
  await tx.begin();
  try {
    const r = new mssql.Request(tx);
    // 业务列(锚点三列由下方统一管理,避免 SET 重复指定)
    const entries = Object.entries(mapped)
      .filter(([col]) => !col.startsWith('__') && !['外部数据ID', '外部单据号', '外部指纹'].includes(col))
      .map(([col, val]) => [`[${col}]`, val]);
    const setPairs = entries.map(([col], i) => `${col}=@p${i}`).join(', ');
    const base = entries.length;
    entries.push(['@__cancel', mapped.__cancel || 'N'], ['@__ctime', mapped.__创建时间], ['@__extid', mapped.外部数据ID],
      ['@__no', mapped.外部单据号], ['@__fp', fp], ['@__now', nowLocal()]);
    const { names } = paramify(r, mssql, entries);
    await r.query(`
      UPDATE ${doc.table} SET
        ${setPairs},
        asp_user1=N'jdy-sync', asp_time1=COALESCE(@p${base + 1}, asp_time1), asp_cancel=@p${base},
        外部数据ID=@p${base + 2}, 外部单据号=@p${base + 3}, 外部指纹=@p${base + 4}
      WHERE 外部数据ID=@p${base + 2} OR (外部数据ID IS NULL AND [${doc.codeCol}]=@p${base + 3});
      IF @@ROWCOUNT = 0
        INSERT INTO ${doc.table} (${entries.slice(0, base).map(([col]) => col).join(', ')}, asp_user1, asp_time1, asp_cancel, 外部数据ID, 外部单据号, 外部指纹)
        VALUES (${names.slice(0, base).join(', ')}, N'jdy-sync', COALESCE(@p${base + 1}, @p${base + 5}), @p${base}, @p${base + 2}, @p${base + 3}, @p${base + 4});`);
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

// ---------- 主流程 ----------

/**
 * 把本次同步的「一个类型」写成一行 ERP 导入日志(erp_imp_log + 最多 5 条样本行 erp_imp_row)。
 * 「数据建模 → ERP系统集成 → ERP导入日志」(面板 ERPLG)读的就是这两张表。
 *
 * 为什么加(2026-10-18 用户报「ERP导入日志无数据」):这两张表建好以来**只有人工补数脚本写过**
 * (`tools/archive/_dm-20261018/_seed-erplg-from-kingdee.mjs`),同步程序从不落库 ⇒ 界面永远空。
 * 现在每次**真的写库**后补一条批次 + 样本行,让「导入历史」跟着同步自己长出来。
 *
 * 只在 inserted+updated > 0 时记(调用点判断):计划任务 5 分钟跑一次的增量若无变化也记,一天
 * 就是 288 条 × 类型数,日志会被刷屏 —— 无变化的「全跳过」不落记录。
 *
 * 批次号前缀 **SYNC-** 与人工补数的 IMP- 区分,可单独回退:
 *   DELETE FROM erp_imp_log WHERE 批次号 LIKE 'SYNC-%';  (明细表同款)
 * 日志写失败只告警不抛:它是旁路记录,不能因为日志表出问题把同步整批回滚。
 */
async function writeImportLog({ mssql, pool, doc, total, inserted, updated, failed, skipped, samples, cfg, modeLabel }) {
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = String(now.getFullYear()).slice(2) + p2(now.getMonth() + 1) + p2(now.getDate())
    + p2(now.getHours()) + p2(now.getMinutes()) + p2(now.getSeconds());
  const batchNo = `SYNC-${stamp}-${doc.code}`.slice(0, 30);
  const target = doc.archive ? doc.table : doc.headTable;
  const okCount = inserted + updated;
  const status = failed > 0 ? '部分失败' : '已入库';
  const remark = `金蝶 ${cfg.kingdee.domain || ''} · ${doc.listPath} · ${modeLabel}`
    + `${skipped ? ` · 无变化/跳过 ${skipped}` : ''}`;
  const fileName = `${doc.label}-${batchNo}.jsonl`;

  const req = new mssql.Request(pool);
  req.input('no', mssql.NVarChar(30), batchNo);
  req.input('type', mssql.NVarChar(20), String(doc.label || doc.code).slice(0, 20));
  req.input('file', mssql.NVarChar(260), fileName);
  req.input('total', mssql.Int, total);
  req.input('ok', mssql.Int, okCount);
  req.input('fail', mssql.Int, failed);
  req.input('skip', mssql.Int, skipped);
  req.input('status', mssql.NVarChar(10), status);
  req.input('by', mssql.NVarChar(50), '金蝶同步');
  req.input('at', mssql.DateTime2, now);
  req.input('remark', mssql.NVarChar(500), remark.slice(0, 500));
  const r = await req.query(`
    INSERT INTO erp_imp_log (批次号,导入类型,文件名,总行数,成功数,失败数,跳过数,状态,操作人,导入时间,备注,asp_user1,asp_time1,asp_cancel)
    VALUES (@no,@type,@file,@total,@ok,@fail,@skip,@status,@by,@at,@remark,N'jdy-sync',GETDATE(),'N');
    SELECT CAST(SCOPE_IDENTITY() AS int) AS id;`);
  const batchId = r.recordset[0].id;

  let rowNo = 0;
  for (const s of samples) {
    rowNo++;
    const req2 = new mssql.Request(pool);
    req2.input('bid', mssql.Int, batchId);
    req2.input('no', mssql.NVarChar(30), batchNo);
    req2.input('line', mssql.Int, rowNo);
    req2.input('src', mssql.NVarChar(50), String(s.srcNo || '').slice(0, 50));
    req2.input('json', mssql.NVarChar(mssql.MAX), String(s.json || '').slice(0, 20000));
    req2.input('parse', mssql.NVarChar(10), 'OK');
    req2.input('tbl', mssql.NVarChar(50), target);
    req2.input('key', mssql.NVarChar(100), String(s.targetKey || '').slice(0, 100));
    req2.input('pst', mssql.NVarChar(10), '已入库');
    req2.input('by', mssql.NVarChar(100), 'jdy-sync');
    await req2.query(`
      INSERT INTO erp_imp_row (批次id,批次号,行号,源单号,原始JSON,解析状态,目标表,目标键,处理状态,asp_user1,asp_time1,asp_cancel)
      VALUES (@bid,@no,@line,@src,@json,@parse,@tbl,@key,@pst,@by,GETDATE(),'N')`);
  }
  return { batchNo, batchId, rows: rowNo };
}

/**
 * MES 里「已审核但还没转ERP」的采购入库单 / 送料暂收单 所引用的采购订单号(2026-11-26)。
 *
 * <p>这些订单的**行级执行量**必须每轮刷新:它们超期后不在增量窗口里,数量会冻结在旧值,
 * 现场据此重复收料,转ERP 时被金蝶以「已经构建了关联关系」拒绝(详见 runCore 里的说明)。
 *
 * <p>合单的单头是多张订单拼的人读串(「订单1、订单2」)⇒ 按分隔符拆开逐个补拉。
 * @returns {Promise<string[]>} 去重后的订单号(上限 200 张,防单轮拖太久)
 */
async function pendingPoNos(pool, mssql) {
  // 列守卫:旧库/陈旧账套可能还没有「是否已转ERP」列(本地 HSDZ_MES 实测缺),
  // 缺列时**不能**整段 SQL 直接报错 —— 退化成"凡是已审核的入库/暂收单都算待转"(宁多拉不漏拉)。
  const colOk = async (table) => {
    try {
      const r = await new mssql.Request(pool).query(
        `SELECT CASE WHEN COL_LENGTH('dbo.${table}', N'是否已转ERP') IS NULL THEN 0 ELSE 1 END AS ok`);
      return !!(r.recordset && r.recordset[0] && r.recordset[0].ok);
    } catch { return false; }
  };
  const [piOk, recvOk] = await Promise.all([colOk('bd_purchase_in'), colOk('sl_recv')]);
  const pending = (t) => (t ? `AND ISNULL(h.是否已转ERP, N'否') <> N'是'` : '');
  const rs = await new mssql.Request(pool).query(`
    SELECT DISTINCT LTRIM(RTRIM(x.no)) AS no FROM (
      SELECT 采购订单号 AS no FROM dbo.bd_purchase_in h
       WHERE 1 = 1 ${pending(piOk)}
         AND EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code = N'PURCHASE_IN'
                     AND s.doc_no = h.单据编号 AND s.shr IS NOT NULL AND ISNULL(s.canceled, 'N') <> N'Y')
      UNION ALL
      SELECT 采购订单号 FROM dbo.sl_recv h
       WHERE 1 = 1 ${pending(recvOk)}
         AND EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code = N'QC_RECV'
                     AND s.doc_no = h.单据编号 AND s.shr IS NOT NULL AND ISNULL(s.canceled, 'N') <> N'Y')
    ) x
    WHERE x.no IS NOT NULL AND LTRIM(RTRIM(x.no)) <> N''`);
  const out = new Set();
  for (const row of rs.recordset || []) {
    for (const part of String(row.no).split(/[、,，;；\s]+/)) {
      const no = part.trim();
      if (no) out.add(no);
    }
  }
  return [...out].slice(0, 200);
}

export async function runCore({ mode, configPath, dryRun = false, probe = false, assumeYes = false, refresh = [], refreshBill = [], noInbound = false, inboundWindowDays = null, types = null, windowDays = null }) {
  configPath = configPath || join(HERE, 'config.json');
  if (!existsSync(configPath)) {
    console.error(`✗ 未找到配置文件 ${configPath}\n  请复制 config.example.json 为 config.json 并填入凭证/数据库信息`);
    process.exit(1);
  }
  const cfg = JSON.parse(readText(configPath));
  setSecret(cfg.kingdee && cfg.kingdee.clientSecret); // 敏感字段解密密钥(官方:密钥=clientSecret,IV 固定)
  resetCryptoStats();
  const s = cfg.sync || {};
  const opt = {
    billStatus: (mode === 'incremental' ? s.billStatus : s.initBillStatus) ?? 'C',
    // 命令行覆盖优先(config.sync.windowDays 是计划任务的默认窗口):
    //   `--types=` / `--window-days=` 用于「服务器 config.json 还没登记新类型」时的一次性补拉/回灌,
    //   例如首次把金蝶历史销售出库单灌进 MES:node sync.mjs --types=SALE_OUT --window-days=1200 --yes
    windowDays: Number(windowDays) > 0 ? Number(windowDays) : (s.windowDays || 31),
    endBiasMinutes: s.endBiasMinutes === undefined ? 180 : s.endBiasMinutes,
    pageSize: s.pageSize || 100,
    maxPages: s.maxPages || 60,
    maxRecords: s.maxRecordsPerType || 0, // >0=每类最多处理 N 条(测试用;0=不限)
    types: (Array.isArray(types) && types.length)
      ? types
      : (Array.isArray(s.types) && s.types.length ? s.types : DOCS.map((d) => d.code)),
    confirmThreshold: s.confirmThreshold === undefined ? 200 : s.confirmThreshold,
    confirmTimeoutSeconds: s.confirmTimeoutSeconds === undefined ? 5 : s.confirmTimeoutSeconds,
    logRetentionDays: s.logRetentionDays || 365,
    backupRetentionDays: s.backupRetentionDays || 365,
  };
  // 2026-11-26 方案二:入库单驱动刷新(配置 sync.inboundWatch;`--no-inbound` 可整轮关掉)
  const inboundCfg = s.inboundWatch && typeof s.inboundWatch === 'object' ? s.inboundWatch : {};
  opt.inboundWatch = { ...inboundCfg, enabled: !noInbound && s.inboundWatch !== false && inboundCfg.enabled !== false };
  logger = makeLogger({ baseDir: HERE, retentionDays: opt.logRetentionDays });
  const docs = DOCS.filter((d) => opt.types.includes(d.code));
  // --refresh=CODE[,CODE…](或 =* / =ALL):忽略库内已有指纹,对这些类型全量重取详情再 upsert。
  // 用途:新接一个金蝶字段(如商品·来料检验)后给存量行补拉一次;指纹永远感知不到的改动也靠它兜底。
  const forceCodes = new Set(refresh.map((x) => String(x).trim().toUpperCase()).filter(Boolean));
  const forceEverything = forceCodes.has('*') || forceCodes.has('ALL');
  // --refresh-bill=单号[,单号…](2026-11-23):点名某几张单**强制重取详情**(单张补同步)。
  // 与 --refresh=CODE 的区别:那个按"类型"全量重取(订单约 2400 张),这个只动点名的几张。
  const refreshBillSet = new Set(refreshBill.map((x) => String(x).trim()).filter(Boolean));
  const statePath = join(HERE, 'state.json');
  const state = existsSync(statePath) ? JSON.parse(readText(statePath)) : {};
  const saveState = () => writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');

  // 跨进程互斥(初始化长跑期间,计划任务的增量自动让行)
  if (!probe && !acquireLock()) return;

  // app-token(缓存约23小时)
  let token = state.appToken;
  if (!(token && state.appTokenExpireAt && Date.now() < state.appTokenExpireAt)) {
    const { token: t, domain } = await fetchAppToken(cfg.kingdee);
    if (domain && domain !== cfg.kingdee.domain) {
      log(`授权信息返回了新的 IDC 域名 ${domain},后续请求已采用`);
      cfg.kingdee.domain = domain;
    }
    state.appToken = token = t;
    state.appTokenExpireAt = Date.now() + 23 * 3600 * 1000;
    saveState();
    log(`app-token 已刷新(缓存至 ${new Date(state.appTokenExpireAt).toLocaleString()})`);
  }
  const modeLabel = mode === 'incremental' ? '增量' : '初始化/复核';
  log(`app-token 就绪(${token.slice(0, 6)}...) [${modeLabel}]`);

  // probe:逐类型验证全链路
  const ctx = {}; // 档案跨条目共享上下文(分类 id→名称/编码 映射)
  if (probe) {
    for (const doc of docs) {
      const q = doc.archive ? { page: '1', page_size: '1' } : { bill_status: opt.billStatus, page: '1', page_size: '1' };
      const data = await kingdeeGet(cfg.kingdee, token, doc.listPath, q);
      log(`probe ${doc.label}:列表 ${data.count} 条(认证正常)`);
      if ((data.rows || []).length) {
        if (doc.afterList) doc.afterList(data.rows, ctx);
        const d = doc.detailPath ? await kingdeeGet(cfg.kingdee, token, doc.detailPath, { id: data.rows[0].id }) : data.rows[0];
        if (doc.archive) console.log(JSON.stringify({ [doc.label]: doc.mapArchive(d, ctx) }, null, 2));
        else console.log(JSON.stringify({ [doc.label]: { 头: doc.mapHead(d, ctx), 行: doc.mapLines(d).slice(0, 2) } }, null, 2));
      }
    }
    log('probe 完成:认证、列表、详情、字段映射全链路正常');
    return;
  }

  let mssql = null, pool = null;
  if (!dryRun) {
    mssql = (await import('mssql')).default;
    pool = new mssql.ConnectionPool({
      server: cfg.database.server, port: cfg.database.port || 1433,
      database: cfg.database.database, user: cfg.database.user, password: cfg.database.password,
      options: { encrypt: !!cfg.database.encrypt, trustServerCertificate: true },
    });
    await pool.connect();
  }

  let totalIn = 0, totalUp = 0, totalFail = 0;
  // ── 2026-11-26:每轮强制补拉「还在等入库/等转ERP」的采购订单 ────────────────────
  // 病根:增量模式按 **modify_start_time = 近 N 天(默认 31)** 过滤,采购订单一旦超过窗口
  // 没被改过,明细就再也不会重取 ⇒ 行已执行数量/行未执行数量 冻结在首次同步那一刻。
  // 生产实例(2026-11-26 客户报障):采购订单 YJ-20261014-03 金蝶 modify_time=2026-10-17(已出窗),
  // 金蝶该行早已全收 1000,MES 仍显示「未入库 1000」⇒ 现场据此又收了一次 300,
  // 转ERP 时金蝶以「部分数据已经构建了关联关系,无法再构建关联关系」拒绝(那一行已关联满)。
  // 处置:MES 里**已审核但还没转ERP**的采购入库单 / 送料暂收单 所引用的采购订单,本轮强制补拉。
  let autoRefreshPos = [];
  // ── ① 方案二(2026-11-26):金蝶里**谁收了货** ⇒ 这些采购订单本轮必刷 ───────────────
  // 触发源 = 采购入库单(含别人在金蝶手工录的、批次 PC0000/空批次的单),按 modify_time 增量扫;
  // 数量仍以金蝶订单行的 in_qty / un_out_qty 为唯一真值(超收负数、退货、换算率都由金蝶算)。
  // 为什么必须有它:窗口外的订单不会重取明细,现场看到的「未入库」是旧数 ⇒ 重复收料/超收死行。
  let inboundPos = [];
  if (opt.inboundWatch.enabled && docs.some((d) => d.code === 'PU_ORDER')) {
    try {
      inboundPos = await inboundWatchedPoNos({
        kingdeeCfg: cfg.kingdee, token, state, saveState,
        options: opt.inboundWatch,
        overrideDays: Number.isFinite(inboundWindowDays) && inboundWindowDays > 0 ? inboundWindowDays : undefined,
        dryRun, log,
      });
      if (inboundPos.length) {
        log(`【采购订单】入库单触发的 ${inboundPos.length} 张订单将强制补拉(不受 ${opt.windowDays} 天窗口限制)`);
      }
    } catch (e) {
      log(`【采购入库】入库单触发扫描失败,本轮跳过该兜底(不影响其余同步):${e.message}`);
    }
  }
  autoRefreshPos.push(...inboundPos);
  // ── ② 待转ERP 单据引用的订单(2026-11-26 上半场)──────────────────────────────
  let pendingPos = [];
  if (pool && docs.some((d) => d.code === 'PU_ORDER')) {
    try {
      pendingPos = await pendingPoNos(pool, mssql);
      if (pendingPos.length) {
        log(`【采购订单】待转ERP单据引用的 ${pendingPos.length} 张订单将强制补拉(不受 ${opt.windowDays} 天窗口限制)`);
      }
    } catch (e) {
      log(`【采购订单】算「待补拉订单」失败,本轮跳过该兜底:${e.message}`);
    }
  }
  autoRefreshPos.push(...pendingPos);
  // 合并去重 + 单轮上限:补拉太多会把一轮拖长(每张 1 次详情 ≈120ms);没轮到的下一轮还会被扫到
  // (入库单水位线未覆盖它们时仍会再次命中,待转ERP 那批则每轮都在名单里)。
  const REFRESH_POS_CAP = 400;
  autoRefreshPos = [...new Set(autoRefreshPos)];
  if (autoRefreshPos.length > REFRESH_POS_CAP) {
    log(`【采购订单】本轮需补拉 ${autoRefreshPos.length} 张,超过单轮上限 ${REFRESH_POS_CAP},其余顺延下一轮`);
    autoRefreshPos = autoRefreshPos.slice(0, REFRESH_POS_CAP);
  }
  /** 补拉名单(Set 版):指纹过滤里要按它强制重取详情,见 changedRows 里的说明 */
  const autoRefreshNos = new Set(autoRefreshPos);
  try {
    for (const doc of docs) {
      // 列表:订单=已审核+时间窗(端点前移规避实测的边界漏单);档案=无过滤全量+指纹跳过(指引 §四.3)
      const listParams = doc.archive
        ? { page: '1', page_size: String(opt.pageSize) }
        : { bill_status: opt.billStatus, page: '1', page_size: String(opt.pageSize) };
      if (!doc.archive && mode === 'incremental') {
        const now = Date.now();
        listParams.modify_start_time = String(now - opt.windowDays * 86400000);
        listParams.modify_end_time = String(now + opt.endBiasMinutes * 60000);
      }
      const rows = [];
      for (let page = 1; page <= opt.maxPages; page++) {
        const data = await kingdeeGet(cfg.kingdee, token, doc.listPath, { ...listParams, page: String(page) });
        for (const r of data.rows || []) rows.push(r);
        const totalPage = Number(data.total_page || 1);
        if (page === 1) log(`【${doc.label}】列表第 1/${totalPage} 页,共 ${data.count} 条${doc.archive ? '(档案全量)' : mode === 'incremental' ? `(近${opt.windowDays}天修改/新增)` : '(全量)'}`);
        if (opt.maxRecords > 0 && rows.length >= opt.maxRecords) break; // 测试上限:够数即停,不再翻页
        if (page >= totalPage) break;
      }
      if (!rows.length) { log(`【${doc.label}】无符合条件${doc.archive ? '档案' : '单据'}`); continue; }
      // 测试上限:每类最多取 N 条(配置 maxRecordsPerType;0=不限)
      const limited = opt.maxRecords > 0 ? rows.slice(0, opt.maxRecords) : rows.slice(); // 复制数组:不定上限时不能与 rows 同引用,下方清空会连它一起清掉
      if (opt.maxRecords > 0) log(`【${doc.label}】测试上限生效:共 ${rows.length} 条 → 只处理前 ${limited.length} 条`);
      rows.length = 0; rows.push(...limited);
      // --refresh-bill:点名的单若不在本轮列表里(超出 31 天窗口 / 已不在 bill_status=C 列表),
      // 按单号单独补一次列表查询塞进来 —— 否则"点名了却什么都没做"会静默通过。
      // 2026-11-26:采购订单额外并入「待转ERP单据引用的订单」(autoRefreshPos),同一条补拉通道。
      const refreshNos = doc.code === 'PU_ORDER' && autoRefreshPos.length
        ? new Set([...refreshBillSet, ...autoRefreshPos])
        : refreshBillSet;
      if (refreshNos.size && !doc.archive) {
        const have = new Set(rows.map((r) => String(r.bill_no || '')).filter(Boolean));
        const missing = [...refreshNos].filter((no) => !have.has(no));
        for (const no of missing) {
          const data = await kingdeeGet(cfg.kingdee, token, doc.listPath, { bill_no: no, page: '1', page_size: '5' });
          for (const r of (data.rows || [])) { rows.push(r); have.add(String(r.bill_no)); }
        }
        const hit = [...refreshNos].filter((no) => have.has(no)).length;
        log(`【${doc.label}】强制补拉 ${refreshNos.size} 张(${refreshBillSet.size ? '点名 ' + refreshBillSet.size + ' + ' : ''}入库单 ${inboundPos.length} + 待转ERP ${pendingPos.length}) → 命中 ${hit} 张`);
      }
      if (doc.afterList) doc.afterList(rows, ctx); // 登记分类映射(供后续条目解析 id→名称/编码)

      // 初始化清污(仅档案+init+真实写库):确认→全量前像备份→删除本同步器先前写入/收编的行→全量重建。
      // 手录行(无外部数据ID且非 jdy-sync 所写)保留,后续按编码列收编接管。
      let archiveInitHandled = false;
      if (doc.archive && mode === 'init' && !dryRun && !probe) {
        const ok = await confirmBatch({
          log, label: `【${doc.label}】`, planned: rows.length,
          threshold: opt.confirmThreshold, assumeYes,
          timeoutMs: (opt.confirmTimeoutSeconds === undefined ? 5 : opt.confirmTimeoutSeconds) * 1000,
        });
        if (!ok) { log(`【${doc.label}】未确认,整类跳过`); continue; }
        await backupBeforeWrite({
          mssql, pool, baseDir: HERE, panel: doc.code,
          headTable: doc.table, lineTable: null, docNos: null, // 全量前像(清污前)
          retentionDays: opt.backupRetentionDays, log,
        });
        const del = await new mssql.Request(pool).query(
          `DELETE FROM ${doc.table} WHERE 外部数据ID IS NOT NULL OR asp_user1 = N'jdy-sync'; SELECT @@ROWCOUNT AS n;`);
        log(`【${doc.label}】初始化清污:删除同步器旧数据 ${del.recordset[0].n} 行(手录行保留),开始全量重建`);
        archiveInitHandled = true; // 后续指纹为空=全量插入;确认与备份不再重复执行
      }

      // 自定义字段复核窗(仅 cfRefresh 的类型=商品):列表行既无 custom_field 也无 modify_time,
      // 指纹对自定义字段永久免疫 ⇒ 把「近 N 天改动过」的商品圈出来,给它们的指纹加当日戳,每天各重取一次详情。
      let cfRecentIds = null, cfStampSuffix = '';
      if (doc.cfRefresh && !probe && doc.archive) {
        const since = Date.now() - CF_REFRESH_WINDOW_DAYS * 86400000;
        const until = Date.now() + opt.endBiasMinutes * 60000;
        cfRecentIds = new Set();
        for (let page = 1; page <= opt.maxPages; page++) {
          const w = await kingdeeGet(cfg.kingdee, token, doc.listPath, {
            page: String(page), page_size: String(opt.pageSize),
            modify_start_time: String(since), modify_end_time: String(until),
          });
          for (const r of w.rows || []) cfRecentIds.add(String(r.id).trim());
          if (page >= Number(w.total_page || 1)) break;
        }
        cfStampSuffix = '|CF' + nowLocal().slice(0, 10); // 当日戳:同日第二次跑即命中同一指纹而跳过
        log(`【${doc.label}】自定义字段复核:近 ${CF_REFRESH_WINDOW_DAYS} 天改动 ${cfRecentIds.size} 条 → 今日各重取一次详情`);
      }
      const forced = forceEverything || forceCodes.has(doc.code);
      if (forced) log(`【${doc.label}】强制刷新(--refresh):忽略库内指纹,全部重取详情`);
      // 订单「明细复核日戳」(见文件上方 orderDailyStampOnly 说明):只动分录的改单不会改变列表级指纹,
      // 每日追加一个日期戳 ⇒ 每天第一轮把窗口内订单详情重取一次,之后同一天命中同一指纹即跳过。
      const dayStamp = doc.archive ? '' : orderDailyStampOnly(mode, nowLocal().slice(0, 10));
      if (dayStamp) log(`【${doc.label}】明细每日复核:窗口内 ${rows.length} 张,今日(${dayStamp.slice(2)})各重取一次详情${dryRun ? '(dry-run 不写库)' : ''}`);
      const fpOf = (row) => doc.fingerprintOf(row)
        + (cfRecentIds && cfRecentIds.has(String(row.id).trim()) ? cfStampSuffix : '')
        + dayStamp;

      // 指纹比对先行:算出真正要写的单(新增/有变化)——提示、备份、写入都只针对它们
      let knownFps = new Map();
      if (!dryRun) {
        const fpTable = doc.archive ? doc.table : doc.headTable;
        const rs = await new mssql.Request(pool).query(
          `SELECT 外部数据ID AS id, 外部指纹 AS fp FROM ${fpTable} WHERE 外部数据ID IS NOT NULL`);
        for (const row of rs.recordset) knownFps.set(String(row.id).trim(), row.fp ? String(row.fp).trim() : '');
      }
      const excluded = excludedSaleOutIds(cfg.database.database, doc.code);
      let excludedCount = 0;
      const changedRows = rows.filter((row) => {
        const id = String(row.id).trim();
        if (excluded.has(id)) {
          excludedCount++;
          return false;
        }
        if (forced) return true; // --refresh:无条件重取(存量补拉新接字段)
        // --refresh-bill:点名单强制重取(单张补同步;不受指纹影响)
        if (refreshBillSet.size && refreshBillSet.has(String(row.bill_no || '').trim())) return true;
        // 2026-11-26:补拉进来的老订单也必须**真的重取详情** —— 它们的表头指纹(状态/关闭/日期/供应商)
        // 往往早就一致了,变的只有行级「已执行/未执行数量」。若照样按指纹跳过,补拉等于白拉
        // (实测:YJ-20261014-03 补拉后仍写 0/1000,就是被这层指纹挡住的)。
        if (autoRefreshNos.has(String(row.bill_no || '').trim())) return true;
        return !(knownFps.has(id) && knownFps.get(id) === fpOf(row));
      });
      const skipped = rows.length - changedRows.length;
      if (excludedCount) log(`【${doc.label}】按正式库清理清单跳过 ${excludedCount} 张`);
      log(`【${doc.label}】共 ${rows.length} 条,待写入 ${changedRows.length} 条${skipped ? `,无变化跳过 ${skipped}` : ''}`);
      if (!changedRows.length) continue;

      // 写库前的物理列白名单(见 tableColumns 头注):自动映射表里可能有「面板标签而非物理列」的键,
      // 不过滤会让整类单据全部写不进去。丢弃的列在下面「完成」那行前统一告警一次。
      const headCols = doc.archive ? null : await tableColumns(mssql, pool, doc.headTable);
      const lineCols = doc.archive ? null : (doc.lineTable ? await tableColumns(mssql, pool, doc.lineTable) : null);
      const droppedCols = new Set();

      // 规范:批量写入前按"实际写入量"提示(超阈值),并只备份将被影响的单据前像;未确认则整类跳过。
      // 注:备份范围=待写单(增量)或全量前像(初始化);无变化时不产生备份文件。
      //     档案+init 已在"初始化清污"处完成确认与全量前像备份(archiveInitHandled),此处跳过。
      if (!dryRun && !archiveInitHandled) {
        const ok = await confirmBatch({
          log, label: `【${doc.label}】`, planned: changedRows.length,
          threshold: opt.confirmThreshold, assumeYes,
          timeoutMs: (opt.confirmTimeoutSeconds === undefined ? 5 : opt.confirmTimeoutSeconds) * 1000,
        });
        if (!ok) continue;
        await backupBeforeWrite({
          mssql, pool, baseDir: HERE, panel: doc.code,
          headTable: doc.archive ? doc.table : doc.headTable,
          lineTable: doc.archive ? null : doc.lineTable,
          keyCol: doc.archive ? '外部数据ID' : '单据编号', // 档案以外部锚点定位受影响行
          docNos: mode === 'init' ? null : (doc.archive ? changedRows.map((r) => String(r.id)) : changedRows.map((r) => r.bill_no).filter(Boolean)),
          retentionDays: opt.backupRetentionDays, log,
        });
      }

      let inserted = 0, updated = 0, failed = 0, dup = 0, done = 0, noCode = 0;
      for (const row of changedRows) {
        done++;
        if (changedRows.length > 200 && done % 500 === 0) log(`【${doc.label}】进度 ${done}/${changedRows.length}(新增${inserted} 更新${updated})`);
        const fp = fpOf(row); // 与上方比对同源(含商品自定义字段复核的当日戳)
        const known = knownFps.has(String(row.id).trim());
        try {
          const raw = doc.detailPath ? await kingdeeGet(cfg.kingdee, token, doc.detailPath, { id: row.id }) : row;
          const d = doc.archive ? mergeListDetail(row, doc.detailPath ? raw : null) : raw; // 档案:列表∪详情(仅列表接口时直接用列表行)
          if (doc.archive) {
            const mapped = {
              ...doc.mapArchive(d, ctx),
              ...autoExtra(doc.code, d),
              外部数据ID: str(d.id), 外部单据号: str(d.number),
              __创建时间: str(d.create_time),
            };
            // 编码列为空的行无法在 MES 建档(该列 NOT NULL,如金蝶里没有员工编码的职员):跳过并计数,不臆造编码
            const code = mapped[doc.codeCol];
            if (code === null || code === undefined || String(code).trim() === '') {
              noCode++;
              log(`⚠ 【${doc.label}】${d.name || d.id} 缺编码列「${doc.codeCol}」,跳过(MES 该列必填)`);
              continue;
            }
            if (dryRun) {
              console.log(`—— 【${doc.label}】${d.number || ''} ${d.name || ''}${mapped.__cancel === 'Y' ? '(停用)' : ''}`);
              continue;
            }
            await upsertArchive(doc, mssql, pool, mapped, fp);
            knownFps.set(String(row.id).trim(), fp);
            known ? updated++ : inserted++;
            if (inserted + updated <= 10 || (inserted + updated) % 100 === 0) {
              log(`【${doc.label}】${known ? '更新' : '新增'} ${d.number || d.id} ${d.name || ''}`);
            }
          } else {
            // 2026-11-29:显式映射优先于自动映射的**空值**(金蝶字段缺省时 autoExtra 写 null)。
            //   SALE_OUT 的「业务类型」是 NOT NULL:历史单 trans_type 为空时,自动映射的 null
            //   会覆盖 mapHead 给的空串 ⇒ 整单 INSERT 失败(首轮回灌 5,243 张)。
            const explicitHead = doc.mapHead(d, ctx);
            for (const [k, v] of Object.entries(autoExtra(doc.code, d))) {
              if (v === null && Object.prototype.hasOwnProperty.call(explicitHead, k)) continue;
              explicitHead[k] = v;
            }
            const head = keepKnownCols({
              ...explicitHead,
              外部数据ID: str(d.id),
              __创建时间: str(d.create_time),
              __已关闭: d.bill_close_state === 'S' || d.bill_close_state === 'H',
              // 金蝶关闭状态原值(2026-09-20 方案 A):S=已关闭(下游全执行完,系统自动)→ MES「已完成」;
              // H=手动关闭(人工终止)→ MES「已中止」;'' / 'C' / 其它 = 未关闭。
              // 只落这个原值,MES 侧状态由它推导;同步不再直接写 stopped(那会覆盖 MES 用户点的中止)。
              __关闭状态: d.bill_close_state === 'S' || d.bill_close_state === 'H' ? d.bill_close_state : null,
            }, headCols, droppedCols);
            const lines = doc.mapLines(d)
              .map((l, i) => ({ ...l, ...autoExtraLines(doc.code, (d.material_entity || [])[i]) })) // 行级全并集合并
              .map((l) => keepKnownCols(l, lineCols, droppedCols));
            if (dryRun) {
              console.log(`—— 【${doc.label}】${head.单据编号}(${head[doc.code === 'PU_ORDER' ? '供应商' : '客户']}) 状态=${head.单据状态} 行数=${lines.length}`);
              continue;
            }
            await upsertDoc(doc, mssql, pool, head, lines, fp);
            knownFps.set(String(row.id).trim(), fp); // 本轮内去重(列表偶有重复行)
            known ? updated++ : inserted++;
            if (inserted + updated <= 10 || (inserted + updated) % 100 === 0) {
              log(`【${doc.label}】${known ? '更新' : '新增'} ${head.单据编号}(${lines.length} 行)`);
            }
          }
          await sleep(doc.detailPath ? 120 : 20); // 详情调用节流;仅列表档案可更密
        } catch (e) {
          if (/duplicate key|2627|2601/i.test(String(e.message))) {
            dup++; // 并发实例已写入(唯一索引兜底),视为让行
            continue;
          }
          failed++;
          log(`✗ 【${doc.label}】单据 ${row.bill_no || row.id} 处理失败: ${e.message}`);
        }
      }
      if (droppedCols.size) {
        log(`⚠ 【${doc.label}】自动映射里有 ${droppedCols.size} 个列在表上不存在,已跳过(不影响其余字段):`
          + `${[...droppedCols].join('、')} —— 见 docs/development/销售出库单同步与出货单打印-20261128.md`);
      }
      log(`【${doc.label}】完成:新增 ${inserted},更新 ${updated},失败 ${failed}${noCode ? `,缺编码跳过 ${noCode}` : ''}${dup ? `,并发让行 ${dup}` : ''}`);
      totalIn += inserted; totalUp += updated; totalFail += failed;
      // ERP 导入日志:本类型**确有写入**才记一条批次(全跳过/全失败的不落,免得计划任务刷屏)。
      // 旁路记录,写不进去只告警,不影响本次同步结果。
      if (!dryRun && inserted + updated > 0) {
        try {
          const samples = changedRows.slice(0, 5).map((row) => ({
            srcNo: doc.archive ? (row.number || row.id) : row.bill_no,
            targetKey: doc.archive ? String(row.id) : String(row.bill_no || ''),
            json: JSON.stringify(row),
          }));
          const rec = await writeImportLog({
            mssql, pool, doc, cfg, modeLabel,
            total: rows.length,
            inserted, updated, failed,
            skipped: skipped + noCode + dup,
            samples,
          });
          log(`【${doc.label}】ERP导入日志: ${rec.batchNo}(样本明细 ${rec.rows} 行)`);
        } catch (e) {
          log(`⚠ 【${doc.label}】ERP导入日志写入失败(不影响同步): ${e.message}`);
        }
      }
    }
  } finally {
    if (pool) await pool.close();
    releaseLock();
  }

  if (!dryRun) {
    state.lastSyncMs = Date.now();
    saveState();
  }
  log(`全部完成:新增 ${totalIn},更新 ${totalUp},失败 ${totalFail}${dryRun ? '(dry-run 未写库)' : ''}`);
  const cs = cryptoStats();
  if (cs.ok || cs.fail) log(`敏感字段解密:成功 ${cs.ok} 个,失败 ${cs.fail} 个${cs.fail ? `(最后原因: ${cs.lastErr})` : ''}`);
  if (totalFail > 0) process.exitCode = 2;
}
