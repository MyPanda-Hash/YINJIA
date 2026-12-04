import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE,'../../../deploy/push/config.json'),'utf8').replace(/^\uFEFF/,'')).kingdee;
cfg.outerInstanceId = cfg.sandboxInstanceId;
const tk = await fetchAppToken(cfg); cfg.domain = tk.domain || cfg.domain;
const r = await kingdeeGet(cfg, tk.token, '/jdy/v2/bd/supplier', { page:'1', page_size:'5', search:'YJ-SX' });
for (const x of (r.rows||[])) console.log(`supplier: ${x.number} | ${x.name}`);
if (!(r.rows||[]).length) {
  const all = await kingdeeGet(cfg, tk.token, '/jdy/v2/bd/supplier', { page:'1', page_size:'5' });
  for (const x of (all.rows||[])) console.log(`  兜底 supplier: ${x.number} | ${x.name}`);
}
