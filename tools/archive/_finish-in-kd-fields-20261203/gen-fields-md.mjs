// 生成:① 金蝶产品入库单完整字段清单(109 键,含中文/非空率/样例) ② 3 张真实单据逐字段取值
import { readFileSync, writeFileSync } from 'node:fs';

const heads = JSON.parse(readFileSync(new URL('./kd-headers.json', import.meta.url), 'utf8'));
const details = JSON.parse(readFileSync(new URL('./kd-details.json', import.meta.url), 'utf8'));
const mes = JSON.parse(readFileSync(new URL('./mes-finish-in.json', import.meta.url), 'utf8'));

const CN = {
  // 表头
  id: '单据 id(金蝶内部)', bill_no: '单据编号', bill_date: '单据日期', bill_status: '单据状态(C=已审核)',
  create_time: '创建时间', modify_time: '修改时间', audit_time: '审核时间',
  creator_id: '创建人 id', creator_name: '创建人', creator_number: '创建人编号',
  modifier_id: '修改人 id', modifier_name: '修改人', modifier_number: '修改人编号',
  bill_type_id: '单据类型 id', bill_type_name: '单据类型名称', bill_type_number: '单据类型编码',
  auditor_id: '审核人 id', auditor_name: '审核人', auditor_number: '审核人编号',
  remark: '表头备注', dept_id: '部门 id', dept_name: '部门', dept_number: '部门编码',
  emp_id: '经手人 id', emp_name: '经手人', emp_number: '经手人工号',
  material_entity: '分录(明细行数组)', custom_field: '表头自定义字段',
  acceptor_id: '验收人 id', acceptor_name: '验收人', acceptor_number: '验收人编号',
  // 分录
  picture: '存货图片', seq: '行号', material_id: '商品 id', material_name: '商品名称', material_number: '商品编码',
  material_is_multi_unit: '商品:多单位', material_is_serial: '商品:序列号管理', material_is_asst_attr: '商品:辅助属性',
  material_is_kf_period: '商品:保质期管理', material_is_batch: '商品:批次管理', material_model: '规格型号',
  stock_id: '仓库 id', stock_name: '仓库', stock_number: '仓库编码', stock_is_allow_freight: '仓库:允许运费',
  sp_id: '仓位 id', sp_name: '仓位', sp_number: '仓位编码',
  aux_prop_id: '辅助属性 id', aux_prop_name: '辅助属性', aux_prop_number: '辅助属性编码',
  aux1_id: '辅助属性1 id', aux1_name: '辅助属性1', aux1_number: '辅助属性1编码',
  aux2_id: '辅助属性2 id', aux2_name: '辅助属性2', aux2_number: '辅助属性2编码',
  aux3_id: '辅助属性3 id', aux3_name: '辅助属性3', aux3_number: '辅助属性3编码',
  barcode: '条形码', batch_no: '批次号', pro_place: '产地', pro_reg_no: '注册证号', pro_license: '生产许可证',
  kf_date: '生产日期', valid_date: '有效期至', kf_type: '保质期类型', kf_period: '保质期', sn_list: '序列号列表',
  sn_list_id: '序列号列表 id', base_unit_id: '基本单位 id', base_unit_name: '基本单位', base_unit_number: '基本单位编码',
  unit_id: '单位 id', unit_name: '单位', unit_number: '单位编码',
  aux_unit_id: '辅助单位 id', aux_unit_name: '辅助单位', aux_unit_number: '辅助单位编码',
  conversion_rate: '换算率(1 单位 = N 基本单位)', qty: '数量', inv_qty: '即时库存数量', base_qty: '基本数量',
  inv_base_qty: '即时库存基本数量', aux_qty: '辅助数量', def_float_qty: '默认浮动数量',
  aux_coefficient: '辅助换算系数', coefficient: '换算系数', price: '单价', cost: '成本', unit_cost: '单位成本',
  comment: '行备注', src_bill_no: '源单编号', src_bill_type_id: '源单类型 id', src_bill_type_name: '源单类型',
  src_bill_type_number: '源单类型编码', src_inter_id: '源单 id', src_bill_date: '源单日期', src_seq: '源单行号',
  src_entry_id: '源单分录 id', custom_entity_field: '分录自定义字段', recv_qty: '已收数量', recv_base_qty: '已收基本数量',
  customer_id: '客户 id', customer_number: '客户编码', customer_name: '客户',
};

const IN_RANGE = (d) => d >= '2026-09-01' && d <= '2026-10-14';
const docs = heads.filter((h) => IN_RANGE(h.bill_date)).map((h) => details[h.bill_no]).filter(Boolean);
const isEmpty = (v) => v === null || v === undefined || v === '' || v === 0 || v === false
  || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

// 逐键统计(表头 / 分录)
function stat(pick) {
  const m = new Map();
  for (const d of docs) {
    for (const [k, v] of Object.entries(pick(d) || {})) {
      const s = m.get(k) || { n: 0, sample: '', samples: new Set() };
      if (!isEmpty(v)) {
        s.n++;
        if (!s.sample) s.sample = String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/[\r\n]+/g, ' ').slice(0, 60);
        if (s.samples.size < 3 && typeof v !== 'object') s.samples.add(String(v).trim().slice(0, 30));
      }
      m.set(k, s);
    }
  }
  return m;
}
const hst = stat((d) => d);
const lst = stat((d) => {
  const acc = {}; for (const l of d.material_entity || []) for (const [k, v] of Object.entries(l)) if (!(k in acc) || isEmpty(acc[k])) acc[k] = v; return acc;
});

// MES 落点
const MES_MAP = {
  bill_no: '单据编号、外部单据号', bill_date: '单据日期', bill_status: '金蝶单据状态(列在,未写)', create_time: '创建时间',
  modify_time: '修改时间', creator_name: '创建人', modifier_name: '修改人', auditor_name: '审核人 / 金蝶审核人(未写)',
  audit_time: '审核时间 / 金蝶审核时间(未写)', bill_type_name: '单据类型、业务类型', dept_name: '部门', dept_number: '部门编码',
  emp_name: '经手人', emp_number: '经手人编码', id: '外部数据ID', remark: '备注',
  seq: '序号', material_number: '产品编码', material_name: '产品名称', material_model: '规格型号',
  unit_name: '计量单位', unit_number: '计量单位', base_unit_name: '基本单位名称', base_unit_number: '基本单位编码',
  base_unit_id: '基本单位id', aux_unit_name: '辅助单位名称', aux_unit_number: '辅助单位编码', aux_unit_id: '辅助单位id',
  conversion_rate: '换算率', coefficient: '换算系数', aux_coefficient: '辅助换算系数', qty: '实收数量',
  inv_qty: '库存数量', stock_name: '仓库', batch_no: '批号', picture: '存货图片',
};
const CN_LINE = { ...CN, id: '分录 id' };
const MES_LINE = { ...MES_MAP, id: '' };
const MES_HEAD = { ...MES_MAP, id: '外部数据ID', material_entity: '明细表 bl_finish_in' };
const NOT_LANDED = new Set(['creator_id', 'creator_number', 'modifier_id', 'modifier_number', 'auditor_id', 'auditor_number',
  'bill_type_id', 'bill_type_number', 'dept_id', 'emp_id', 'acceptor_id', 'acceptor_name', 'acceptor_number', 'custom_field',
  'material_id', 'stock_id', 'unit_id', 'base_unit_id', 'aux_unit_id', 'stock_number', 'base_qty', 'material_is_multi_unit',
  'material_is_serial', 'material_is_asst_attr', 'material_is_kf_period', 'material_is_batch', 'stock_is_allow_freight']);

const md = [];
const P = (s = '') => md.push(s);
const rate = (n) => `${Math.round((100 * n) / docs.length)}%`;

P('# 金蝶「产品入库单」完整字段清单(接口返回的全部键)');
P();
P(`> 取样:2026-09-01~2026-10-14 逐单详情 **${docs.length} 张 / ${docs.reduce((s, d) => s + (d.material_entity || []).length, 0)} 行**;`);
P('> 来源 `GET /jdy/v2/scm/inv_product_detail?id=…`,列表接口 `GET /jdy/v2/scm/inv_product`。');
P('> 「非空率」= 该键有值的单据数 ÷ 取样张数(分录键按「任一行有值」计)。');
P('> 「MES 落点」= MES 面板 `FINISH_IN` 里对应的字段(物理列同名);«—» = 没有对应列。');
P();
P('## 一、表头(31 键)');
P();
P('| # | 键 | 中文 | 非空率 | 样例值 | MES 落点 |');
P('|---|---|---|---|---|---|');
let i = 0;
for (const [k, s] of [...hst].sort((a, b) => b[1].n - a[1].n)) {
  i++;
  const mes = MES_HEAD[k] || (NOT_LANDED.has(k) ? '不落(内部 id/属性)' : '—');
  const sample = s.sample ? s.sample.replace(/\|/g, '/') : '(恒空)';
  P(`| ${i} | \`${k}\` | ${CN[k] || ''} | ${s.n}/${docs.length} · ${rate(s.n)} | ${sample} | ${mes} |`);
}
P();
P('## 二、分录(78 键)');
P();
P('| # | 键 | 中文 | 非空率 | 样例值 | MES 落点 |');
P('|---|---|---|---|---|---|');
i = 0;
for (const [k, s] of [...lst].sort((a, b) => b[1].n - a[1].n)) {
  i++;
  const mes = MES_LINE[k] || (NOT_LANDED.has(k) ? '不落(内部 id/属性)' : '—');
  const sample = s.sample ? s.sample.replace(/\|/g, '/') : '(恒空)';
  P(`| ${i} | \`${k}\` | ${CN_LINE[k] || ''} | ${s.n}/${docs.length} · ${rate(s.n)} | ${sample} | ${mes} |`);
}
P();
P('> ⚠ `src_seq` / `src_entry_id` / `src_inter_id` / `recv_qty` / `recv_base_qty` 接口返回字符串 `"0"`,');
P('> 上面按"有值"计,业务上等于空 —— 本账套产品入库单**不挂源单**。');
writeFileSync(new URL('./字段清单-金蝶产品入库单.md', import.meta.url), md.join('\n'), 'utf8');
console.log('字段清单已写,表头', hst.size, '键,分录', lst.size, '键');

// ── 3 张真实单据逐字段取值 ──
const picks = ['CPRK-20260901-00001', 'CPRK-20261012-00004', 'CPRK-20261203-00005'];
const out = [];
out.push('# 金蝶「产品入库单」真实单据逐字段取值(3 张)');
out.push('');
out.push('> 表头逐键 + 每行分录逐键,空值保留(标 `(空)`)。这三张分别代表:多单位商品(kg/g)、');
out.push('> 单单位带批次(支/PC0000)、以及当前最新一张(2026-12-03)。');
for (const no of picks) {
  const d = details[no];
  if (!d) { out.push(`\n## ${no}\n\n(本次未取到详情)`); continue; }
  out.push('');
  out.push(`## ${no} · ${d.bill_date} · ${d.dept_name} · ${d.emp_name} · ${d.bill_status === 'C' ? '已审核' : d.bill_status}`);
  out.push('');
  out.push('### 表头');
  out.push('');
  out.push('| 键 | 中文 | 值 |');
  out.push('|---|---|---|');
  for (const [k, v] of Object.entries(d)) {
    if (k === 'material_entity') continue;
    const show = isEmpty(v) ? '(空)' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
    out.push(`| \`${k}\` | ${CN[k] || ''} | ${show.replace(/\|/g, '/')} |`);
  }
  out.push('');
  out.push(`### 分录(${(d.material_entity || []).length} 行)`);
  for (const [n, l] of (d.material_entity || []).entries()) {
    out.push('');
    out.push(`**第 ${n + 1} 行**`);
    out.push('');
    out.push('| 键 | 中文 | 值 |');
    out.push('|---|---|---|');
    for (const [k, v] of Object.entries(l)) {
      const show = isEmpty(v) ? '(空)' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
      out.push(`| \`${k}\` | ${CN[k] || ''} | ${show.replace(/\|/g, '/')} |`);
    }
  }
}
writeFileSync(new URL('./样单-金蝶产品入库单.md', import.meta.url), out.join('\n'), 'utf8');
console.log('样单已写,张数', picks.length);
