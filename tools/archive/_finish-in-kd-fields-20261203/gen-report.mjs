// 生成证据文档 README.md:金蝶产品入库单字段清单 + 与 MES 产成品入库单的对齐核对
import { readFileSync, writeFileSync } from 'node:fs';

const heads = JSON.parse(readFileSync(new URL('./kd-headers.json', import.meta.url), 'utf8'));
const details = JSON.parse(readFileSync(new URL('./kd-details.json', import.meta.url), 'utf8'));
const mes = JSON.parse(readFileSync(new URL('./mes-finish-in.json', import.meta.url), 'utf8'));
const recon = JSON.parse(readFileSync(new URL('./recon-result.json', import.meta.url), 'utf8'));

const IN_RANGE = (d) => d >= '2026-09-01' && d <= '2026-10-14';
const docs = heads.filter((h) => IN_RANGE(h.bill_date)).map((h) => details[h.bill_no]).filter(Boolean);

const isEmpty = (v) => v === null || v === undefined || v === '' || v === 0 || v === false
  || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

function fill(docsList, pick) {
  const m = new Map();
  for (const d of docsList) {
    for (const [k, v] of Object.entries(pick(d) || {})) {
      const s = m.get(k) || { n: 0, sample: '' };
      if (!isEmpty(v)) { s.n++; if (!s.sample) s.sample = String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/\|/g, '/').slice(0, 46); }
      m.set(k, s);
    }
  }
  return m;
}
const hf = fill(docs, (d) => d);
const lf = fill(docs, (d) => {
  const acc = {}; for (const l of d.material_entity || []) for (const [k, v] of Object.entries(l)) if (!(k in acc) || isEmpty(acc[k])) acc[k] = v; return acc;
});

// 金蝶键 → MES 映射(本表由 2026-10-14 字段文档 + 本次数据实测共同确认)
const HEAD_MAP = {
  bill_no: ['单据编号 / 外部单据号', '导入写「单据编号」「外部单据号」'],
  bill_date: ['单据日期', ''],
  bill_status: ['金蝶单据状态', '⚠ 列存在但导入未写(231/231 空)'],
  create_time: ['创建时间', ''],
  modify_time: ['修改时间', ''],
  creator_name: ['创建人', ''],
  modifier_name: ['修改人', ''],
  auditor_name: ['审核人 / 金蝶审核人', '「审核人」写入;「金蝶审核人」未写'],
  audit_time: ['审核时间 / 金蝶审核时间', '「审核时间」写入;「金蝶审核时间」未写'],
  bill_type_name: ['单据类型 / 业务类型', ''],
  dept_name: ['部门', ''],
  dept_number: ['部门编码', ''],
  emp_name: ['经手人', ''],
  emp_number: ['经手人编码', '金蝶 86% 有值,MES 198/231'],
  id: ['外部数据ID', ''],
  remark: ['备注', '金蝶侧 0% 有值'],
};
const LINE_MAP = {
  seq: ['序号', ''],
  material_number: ['产品编码', ''],
  material_name: ['产品名称', ''],
  material_model: ['规格型号', '88% 有值'],
  unit_name: ['计量单位', ''],
  unit_number: ['计量单位', '与 unit_name 同义'],
  base_unit_name: ['基本单位名称', ''],
  base_unit_number: ['基本单位编码', ''],
  base_unit_id: ['基本单位id', ''],
  aux_unit_name: ['辅助单位名称', '仅多单位商品(6%)'],
  aux_unit_number: ['辅助单位编码', '同上'],
  aux_unit_id: ['辅助单位id', '同上'],
  conversion_rate: ['换算率', '同上'],
  coefficient: ['换算系数', ''],
  aux_coefficient: ['辅助换算系数', '同上'],
  qty: ['实收数量', ''],
  inv_qty: ['库存数量', '93% 有值'],
  stock_name: ['仓库', ''],
  batch_no: ['批号', '81% 有值(其余商品不按批次管理)'],
  picture: ['存货图片', '1% 有值'],
};
const UNMAPPED_HEAD = {
  creator_id: '金蝶内部 id(跨账套无效)', creator_number: '金蝶内部编号', modifier_id: '金蝶内部 id',
  modifier_number: '金蝶内部编号', auditor_id: '金蝶内部 id', auditor_number: '金蝶内部编号',
  dept_id: '金蝶内部 id', emp_id: '金蝶内部 id', bill_type_id: '单据类型常量(inv_product_bill)',
  bill_type_number: '单据类型常量',
};
const UNMAPPED_LINE = {
  id: '分录 id', material_id: '金蝶内部 id', stock_id: '金蝶内部 id', unit_id: '金蝶内部 id',
  aux_unit_id: '金蝶内部 id', stock_number: '产品入库行无「仓库编码」列(转ERP按名称解析)',
  base_qty: '金蝶按 qty×系数自算,保存接口不接受', material_is_multi_unit: '商品属性',
  material_is_serial: '商品属性', material_is_asst_attr: '商品属性', material_is_kf_period: '商品属性',
  material_is_batch: '商品属性', stock_is_allow_freight: '商品属性',
};
const EMPTY_ONLY = new Set(['src_inter_id', 'src_seq', 'src_entry_id', 'recv_qty', 'recv_base_qty']);
const SPECIAL_NOTE = { sn_list_id: '账套不用序列号,恒为空', material_entity: '明细行数组 → `bl_finish_in`' };

const pct = (n) => `${Math.round((100 * n) / docs.length)}%`;
const lines = [];
const W = (s = '') => lines.push(s);

W('# 金蝶「产品入库单」字段拉取 + 与 MES「产成品入库单」对齐核对');
W();
W('> 2026-12-03 17:40~18:00,只读。金蝶真实账套(clientId 359797 / outerInstanceId 580147507460444160)只发 GET;');
W('> MES 只跑 SELECT。未写任何一侧数据。');
W('> ');
W('> **数据源**:金蝶 OpenAPI `GET /jdy/v2/scm/inv_product`(+ `_detail`);MES 本机 `HSDZ_MES` 库。');
W('> 生产服务器库(36.140.66.163:1433)凭据不在本机,未连;服务器侧要用同一套脚本换个连接串再跑。');
W();
W('## 一、结论(能不能对上)');
W();
W('| 维度 | 结论 |');
W('|---|---|');
W('| 字段级 | **能对上**。金蝶表头 31 键 / 分录 78 键;其中 16 个表头键、20 个分录键在 MES 有落点(含 2 组同义键共列);其余有值的键都是金蝶内部 id 或商品属性,跨账套无意义,不需要落 |');
W('| 数据级(导入窗口 2026-09-01~10-14) | **227 / 232 张逐单逐行完全一致**(单号、日期、部门、经手人、物料编码、数量、单位、仓库、批号全等);4 张有差异、1 张金蝶有 MES 没有 |');
W('| 跨越导入窗口 | **对不上**。MES 只有 2026-10-16 一次性导入的 2026-09-01~10-14 这 231 张;金蝶 2026-10-15 之后又新增 321 张,MES 一张都没有 |');
W('| 反向(MES→金蝶) | MES 自建 431 张 `FI-` 单,金蝶**一张都没有**(418 张是 2026-10-18「工单全流程推进」作业造的数据,13 张是报工自动生成的草稿) |');
W();
W('一句话:**导入窗口内字段和数据能真实对上(227/232 = 97.8%);但这是一次性快照,不是同步 —— 窗口外的两侧各自新增,互相看不见。**');
W();
W('## 二、金蝶侧:产品入库单当前字段内容(实测 232 张已审核单)');
W();
W(`账套内共 **${heads.length}** 张,全部已审核(C);本表取样 = 与 MES 导入窗口重合的 **2026-09-01~2026-10-14 共 ${docs.length} 张**(逐单取详情,共 ${(recon.lStats.total, docs.reduce((s, d) => s + (d.material_entity || []).length, 0))} 行分录)。`);
W();
W('### 2.1 表头(31 键)');
W();
W('| 金蝶键 | 非空 | 样例值 | MES 落点 | 说明 |');
W('|---|---|---|---|---|');
for (const [k, s] of [...hf].sort((a, b) => b[1].n - a[1].n)) {
  if (SPECIAL_NOTE[k]) {
    W(`| \`${k}\` | ${s.n}/${docs.length} · ${pct(s.n)} | ${s.sample ? s.sample.slice(0, 40) + '…' : '(空)'} | ${SPECIAL_NOTE[k]} |  |`);
    continue;
  }
  const m = HEAD_MAP[k];
  const mesCell = m ? `\`${m[0]}\`` : (UNMAPPED_HEAD[k] ? '不落' : '—');
  const note = m ? m[1] : (UNMAPPED_HEAD[k] || (s.n === 0 ? '恒空' : ''));
  W(`| \`${k}\` | ${s.n}/${docs.length} · ${pct(s.n)} | ${s.sample || '(空)'} | ${mesCell} | ${note} |`);
}
W();
W('### 2.2 分录(78 键)');
W();
W('| 金蝶键 | 非空 | 样例值 | MES 落点 | 说明 |');
W('|---|---|---|---|---|');
for (const [k, s] of [...lf].sort((a, b) => b[1].n - a[1].n)) {
  if (SPECIAL_NOTE[k] && k !== 'material_entity') {
    W(`| \`${k}\` | ${s.n}/${docs.length} · ${pct(s.n)} | ${s.sample || '(空)'} | 不落 | ${SPECIAL_NOTE[k]} |`);
    continue;
  }
  const m = LINE_MAP[k];
  const mesCell = m ? `\`${m[0]}\`` : (UNMAPPED_LINE[k] ? '不落' : (EMPTY_ONLY.has(k) ? '不落' : '—'));
  let note = m ? m[1] : (UNMAPPED_LINE[k] || '');
  if (s.n && EMPTY_ONLY.has(k) && !note) note = '接口恒返回 "0"/空(无源单)';
  if (!s.n && !note) note = '恒空';
  W(`| \`${k}\` | ${s.n}/${docs.length} · ${pct(s.n)} | ${s.sample || '(空)'} | ${mesCell} | ${note} |`);
}
W();
W('> ⚠ `src_inter_id` / `src_seq` / `src_entry_id` / `recv_qty` / `recv_base_qty` 接口返回的是字符串 `"0"`(占位),');
W('> 业务上等于空 —— 本账套的产品入库单**没有挂任何源单**。');
W();
W('### 2.3 各月张数(3204 张全量)');
W();
const byMonth = {};
for (const h of heads) { const m = h.bill_date.slice(0, 7); byMonth[m] = (byMonth[m] || 0) + 1; }
W('| 月 | 张数 |'); W('|---|---|');
for (const m of Object.keys(byMonth).sort()) W(`| ${m} | ${byMonth[m]} |`);
W();
W('## 三、MES 侧:产成品入库单字段(65 个登记字段)');
W();
W('- 表头表 `bd_finish_in` 66 列,明细表 `bl_finish_in` 59 列;面板 `FINISH_IN` 在 `yj_field` 登记 65 个字段(query+header 9 / header 27 / detail 26 / query+detail 2 / query+header+detail 1)。');
W('- 金蝶没有、只在 MES 有的字段(**对账时不要拿去跟金蝶比**):');
W('  表头 `入库类别` `生产车间` `加工单号` `批次号` `工单行号` `销售订单号` `匹配来源单号` `凭证字号` `项目` `外部指纹` `ERP单号` `是否已转ERP` `转ERP操作人` `转ERP时间` `出货检验功能单号` `出货检验表观单号`;');
W('  明细 `智能选单` `金额` `单价` `检验方式` `现存量` `现存量说明` `图号` `仓位编码` `生产数量` `不合格数量`。');
W('- `加工单号` 231/231 有值,但**不是金蝶给的**(金蝶无此键):2026-10-22 两次回填脚本按「产品对得上 + 时间就近」补的(M2/M3/M4 三档,见 `tools/migrate-finish-in-wo-backfill*.sql`),`工单行号` 只填了 37/231。');
W();
W('### MES 落数现状(231 张金蝶导入单)');
W();
W('| 字段 | 有值/231 | 备注 |');
W('|---|---|---|');
W('| 单据日期/单据编号/部门/经手人/审核人/审核时间 | 231 | 与金蝶逐单一致 |');
W('| 加工单号 | 231 | MES 回填(非金蝶) |');
W('| 工单行号 | 37 | 同上 |');
W('| 经手人编码 | 198 | 金蝶 199 张有值 |');
W('| 仓库(表头) | **0** | 仓库只在明细行(`bl_finish_in.仓库` 807/807) |');
W('| 批次号(表头)/工单批次 | **0** | 表头批次号只有 MES 自建单才填 |');
W('| 备注 / 金蝶单据状态 / 金蝶审核人 / 金蝶审核时间 / 出货检验两单号 | **0** | 列已建,导入未写 |');
W('| 明细 规格型号 755/807、批号 538/807、库存数量 807/807 | | 与金蝶非空率一致 |');
W('| 明细 单价/金额/检验方式/现存量/图号/仓位编码/不合格数量 | **0** | 金蝶侧 price/cost 也是 0% |');
W();
W('## 四、数据级对账:231 张逐单逐行');
W();
W('| 项 | 结果 |');
W('|---|---|');
W('| 参与对账 | 231 张(MES `CPRK-*`) |');
W('| 完全一致 | **227 张** |');
W('| 有差异 | 4 张(2 张业务字段差异 + 2 张仅规格型号差异,见下) |');
W('| 金蝶有、MES 无 | 1 张 `CPRK-20260929-00005` |');
W('| 合计数量 | MES 1,100,895.8 / 金蝶 1,101,135.8(差 240 = 下面那张单的一行) |');
W();
W('### 差异明细');
W();
W('1. **`CPRK-20261008-00005`** — 第 5 行 实收数量 MES 781 / 金蝶 1021;审核时间 MES 2026-10-08 20:03:25 / 金蝶 2026-11-03 09:07:31。');
W('   原因:金蝶 11-03 弃审改单后重新审核,MES 的 10-16 导入快照不会跟着改 ⇒ **导入之后金蝶的修改 MES 看不见**。');
W('2. **`CPRK-20261012-00004`** — 第 2 行 产品名称 MES「折叠复合阻垢炭棒/滤芯」/ 金蝶「阻垢复合滤芯」(编码相同)。金蝶后来改了商品名,同上原因。');
W('3. **`CPRK-20260907-00001` 第 4 行 / `CPRK-20260912-00004` 第 3 行** — 规格型号对不上:');
W('   MES `63*40*243` / `38*13*141`,金蝶单据快照 `63*40*242.5` / `38*13*142`。');
W('   原因:**MES 明细的「规格型号」取的是商品档案 `bs_inv.规格型号`,不是单据上的快照**;这两行档案值与金蝶单据快照相不同(数量、物料、批号都一样)。');
W('4. **`CPRK-20260929-00005`** — 金蝶 2026-09-29 建单、**2026-10-16 16:13:39 才审核**;导入作业在它审核之前跑的,所以没抓到。补拉这一张即可(2 行:399 支 C-95-41 / 756 支 C-83-02,成品B仓)。');
W();
W('## 五、对不上的三块(要"真实可对上"就得处理)');
W();
W('| # | 现象 | 量 | 说明 |');
W('|---|---|---|---|');
W('| 1 | 金蝶 2026-10-15 起新增、MES 没有 | **321 张**(10 月 106 / 11 月 194 / 12 月 21) | MES 没有产品入库单的增量同步入口:历史上只有 2026-10-16 一次性导入 |');
W('| 2 | MES `FI-` 单在金蝶不存在 | **431 张**(已审核 418 = 384 有效 + 34 作废;草稿 13 = 11 有效 + 2 作废) | 418 张已审核的是 2026-10-18「生产工单全流程推进」作业直接写库造的(`tools/archive/_wo-flow-20261018/` README:入库 418 张);13 张草稿是报工自动生成;全部 `是否已转ERP` 空/否、`ERP单号` 空 ⇒ 从未推过金蝶 |');
W('| 3 | 导入后金蝶的改动 MES 不跟随 | 2 张已知 | 一次性快照的固有问题;见 §四 |');
W();
W('> MES 面板其实**有「转ERP」按钮**(`PanelConfigService` FINISH_IN 按钮组,2026-10-14 加),`KingdeePushService` 也支持 `inv_product`;');
W('> 但现有 431 张自建单没有一张走过这条路(造数直接写库、草稿还没提交审核)。');
W();
W('## 六、复跑方式(全部只读)');
W();
W('```powershell');
W('cd D:\\workspace\\yinjia');
W('node tools\\archive\\_finish-in-kd-fields-20261203\\probe-kd-inv-product.mjs   # 字段全集/张数');
W('node tools\\archive\\_finish-in-kd-fields-20261203\\pull-kd-headers.mjs        # 金蝶全部表头 → kd-headers.json');
W('node tools\\archive\\_finish-in-kd-fields-20261203\\pull-kd-details.mjs        # 逐单详情 → kd-details.json');
W('node tools\\archive\\_finish-in-kd-fields-20261203\\q-mes-data.mjs             # MES 全量 → mes-finish-in.json');
W('node tools\\archive\\_finish-in-kd-fields-20261203\\compare-heads.mjs          # 表头集合对账');
W('node tools\\archive\\_finish-in-kd-fields-20261203\\analyze-fields-recon.mjs   # 字段填充率 + 逐单逐行对账');
W('node tools\\archive\\_finish-in-kd-fields-20261203\\analyze-extra.mjs          # 缺失单详情 + 字段漂移');
W('```');
W();
W('产物:`kd-headers.json` / `kd-details.json`(530 张详情)/ `mes-finish-in.json` / `recon-result.json`。');
writeFileSync(new URL('./README.md', import.meta.url), lines.join('\n'), 'utf8');
console.log('README.md 已生成,行数', lines.length);
