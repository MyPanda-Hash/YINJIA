/**
 * 只读:把金蝶采购入库单的原始返回全字段打出来(列表行 + 明细域),用来判定
 * bill_status='C' 到底是「已审核」还是「未审核」,以及审核人/审核时间存在哪个键。
 * 用法:node .../_q-raw-keys.mjs CGRK-20261201-03915 [对照单号...]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const cfg = JSON.parse(readFileSync(join(ROOT, 'deploy', 'config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const { fetchAppToken, kingdeeGet } = await import('file://' + join(ROOT, 'deploy', 'kingdee-client.mjs').replace(/\\/g, '/'));
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;

const NOS = process.argv.slice(2);
for (const NO of NOS) {
  const res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_no: NO, page: '1', page_size: '5' });
  console.log(`\n===== ${NO} 列表命中 ${(res.rows || []).length} =====`);
  for (const h of res.rows || []) {
    console.log('  列表行全键:');
    for (const [k, v] of Object.entries(h)) {
      if (v === null || v === undefined || String(v).trim() === '') continue;
      console.log(`    ${k} = ${String(v).slice(0, 120)}`);
    }
    const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(h.id) });
    console.log('  明细域顶层键:', Object.keys(d).join(', '));
    for (const [k, v] of Object.entries(d)) {
      if (k === 'material_entity') continue;
      if (v === null || v === undefined || typeof v === 'object') continue;
      if (String(v).trim() === '') continue;
      console.log(`    [明细域] ${k} = ${String(v).slice(0, 120)}`);
    }
    for (const e of d.material_entity || []) {
      console.log(`    行 seq=${e.seq} 物料=${e.material_number} 数量=${e.qty} 批号=${e.batch_no || '-'}`
        + ` 源单=${e.src_bill_no || '-'} 源单行=${e.src_seq || '-'} 行关闭=${e.close_state}`
        + ` 行状态键: ${Object.keys(e).filter((k) => /status|state|audit/i.test(k)).map((k) => k + '=' + e[k]).join(' ')}`);
    }
  }
}
