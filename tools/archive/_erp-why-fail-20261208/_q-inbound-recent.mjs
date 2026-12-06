/**
 * 只读探针(2026-12-08):转ERP 报「网络互斥失败」时,金蝶侧到底有没有已经建出单 ——
 * 判断是「纯并发锁冲突、重试即可」还是「金蝶其实建成功了、只是回包失败(重试会重复/撞关联)」。
 *
 * 用法(仓库根目录):
 *   node tools/archive/_erp-why-fail-20261208/_q-inbound-recent.mjs            # 最近 40 张
 *   node tools/archive/_erp-why-fail-20261208/_q-inbound-recent.mjs YJ-AJ-003  # 只看含该物料的
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const cfg = JSON.parse(readFileSync(resolve(root, 'deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
if (tk.domain) cfg.domain = tk.domain;

const wantMat = (process.argv[2] || '').trim();
const n = (v) => (v === undefined || v === null ? '' : String(v));

const d = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_inbound', { page: '1', page_size: '40' });
const rows = d.rows || [];
console.log(`金蝶采购入库单 最近 ${rows.length} 张:`);
for (const r of rows) {
  console.log(`  ${n(r.bill_no)} | 日期=${n(r.bill_date)} | 供应商=${n(r.supplier_name)} | 状态=${n(r.bill_status)} | 备注=${n(r.remark).slice(0, 40)}`);
}

if (wantMat) {
  console.log(`\n逐张查明细找物料 ${wantMat}:`);
  for (const r of rows) {
    try {
      const det = await kingdeeGet(cfg, tk.token, '/jdy/v2/scm/pur_inbound_detail', { id: r.id });
      const hit = (det.material_entity || []).filter((e) => n(e.material_number) === wantMat);
      if (!hit.length) continue;
      console.log(`★ ${n(r.bill_no)} 日期=${n(r.bill_date)} 供应商=${n(r.supplier_name)} 备注=${n(r.remark).slice(0, 40)}`);
      for (const e of det.material_entity) {
        console.log(`   seq=${n(e.seq)} ${n(e.material_number)} qty=${n(e.qty)}`
          + ` 源单=${n(e.src_bill_no) || '-'} src_seq=${n(e.src_seq) || '-'}`);
      }
    } catch (e) { /* 单张失败不挡整体 */ }
  }
}
