import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(HERE, '../../../deploy/config.json'), 'utf8').replace(/^\uFEFF/, '')).kingdee;
const tk = await fetchAppToken(cfg);
cfg.domain = tk.domain || cfg.domain;
const token = tk.token;
console.log('domain=' + cfg.domain + ' instance=' + cfg.outerInstanceId);
const res = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound', { bill_no: 'CGRK-20261209-04020', page: '1', page_size: '20' });
console.log(JSON.stringify(res).slice(0, 1500));
