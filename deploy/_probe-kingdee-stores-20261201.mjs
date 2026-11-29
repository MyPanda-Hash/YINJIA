// 只读：金蝶仓库档案现行状态（确认新建仓 + 启用仓位管理是否真的落库）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet } from './kingdee-client.mjs';
const cfg = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).kingdee;
const { token } = await fetchAppToken(cfg);
const r = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '200' });
if (!r.ok) { console.log('失败:', r.error); process.exit(1); }
console.log(`仓库 ${r.data.count} 个：`);
for (const s of r.data.rows) console.log(`  ${String(s.number).padEnd(10)} ${String(s.name).padEnd(14)} 启用仓位管理=${s.is_allow_freight}  启用=${s.enable}`);
