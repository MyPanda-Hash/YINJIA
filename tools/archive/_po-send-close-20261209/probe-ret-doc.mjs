/**
 * 只读:看金蝶那张采购退货单 CGTH-20261207-00132 到底是什么状态、谁建的、挂的是哪张入库单。
 * 用法:node probe-ret-doc.mjs [退货单号]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
const n = (v) => (v === undefined || v === null ? '' : String(v));

const NO = process.argv[2] || 'CGTH-20261207-00132';
for (const st of ['C', 'Z', '']) {
  const p = { bill_no: NO, page: '1', page_size: '5' };
  if (st) p.bill_status = st;
  const res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', p);
  const rows = res.rows || [];
  if (!rows.length) { console.log(`[status=${st || '默认'}] 无`); continue; }
  for (const r of rows) {
    console.log(`[status=${st || '默认'}] ${n(r.bill_no)} id=${n(r.id)} 状态=${n(r.bill_status)}`
      + ` 日期=${n(r.bill_date)} 供应商=${n(r.supplier_name)} 审核人=${n(r.auditor_name)} 审核时间=${n(r.audit_time)}`
      + ` 制单人=${n(r.creator_name)} 创建时间=${n(r.create_time)} outside_pk_id=${n(r.outside_pk_id)} 备注=${n(r.remark)}`);
    const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret_detail', { id: String(r.id) });
    for (const e of d.material_entity || []) {
      console.log(`   行 seq=${n(e.seq)} 物料=${n(e.material_number)} 数量=${n(e.qty)} 单价=${n(e.price)}`
        + ` 源单=${n(e.src_bill_no)} src_seq=${n(e.src_seq)} 源单类型=${n(e.src_bill_type_name)}`);
    }
  }
}
