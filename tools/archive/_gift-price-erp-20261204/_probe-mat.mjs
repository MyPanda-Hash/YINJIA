import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE,'../../../deploy/push/config.json'),'utf8').replace(/^\uFEFF/,'')).kingdee;
cfg.outerInstanceId = cfg.sandboxInstanceId;
const tk = await fetchAppToken(cfg); cfg.domain = tk.domain || cfg.domain;
const want = ['YJ-SX-003-1','YJ-TS-032','C-95-13','YJ-XH-001'];
for (const w of want) {
  const r = await kingdeeGet(cfg, tk.token, '/jdy/v2/bd/material', { page:'1', page_size:'5', search: w });
  const rows = r.rows || [];
  const hit = rows.find(x => String(x.number) === w);
  console.log(`${w}: ${hit ? '存在 -> id=' + hit.id + ' name=' + hit.name : '不存在(搜索返回 ' + rows.length + ' 行,首行=' + (rows[0]?.number||'-') + ')'}`);
}
