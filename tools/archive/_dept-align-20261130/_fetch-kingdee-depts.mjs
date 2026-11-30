// 只读:拉银嘉真实账套(outerInstanceId)全部部门档案,输出 JSON 供比对
// 用法: node _fetch-kingdee-depts.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8')).kingdee;
if (!cfg.outerInstanceId) throw new Error('deploy/config.json 未配置 outerInstanceId(真实账套),拒绝运行');
const { token, domain } = await fetchAppToken(cfg);
const kd = { ...cfg, domain };

const rows = [];
for (let page = 1; page <= 50; page++) {
  const data = await kingdeeGet(kd, token, '/jdy/v2/bd/department', { page: String(page), page_size: '100' });
  const list = data.rows || data.list || [];
  rows.push(...list);
  if (list.length < 100) break;
}
const out = rows.map((r) => ({
  id: String(r.id), number: String(r.number), name: String(r.name),
  enable: String(r.enable), parent_number: r.parent_number || '', parent_name: r.parent_name || '',
  level: r.level || '', long_number: r.long_number || '', is_leaf: r.is_leaf,
}));
writeFileSync(new URL('./kingdee-depts.json', import.meta.url), JSON.stringify(out, null, 2), 'utf8');
console.log(`金蝶真实账套部门 ${out.length} 条:`);
for (const r of out) console.log(`${r.number}\t${r.name}\tenable=${r.enable}\tparent=${r.parent_number}`);
