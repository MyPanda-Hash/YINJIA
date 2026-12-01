// 沙箱探针：仓库档案能不能通过 API 新建/改「启用仓位管理」（只对沙箱）
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeTryGet, kingdeePost } from './kingdee-client.mjs';
const pushCfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const cfg = { clientId: pushCfg.clientId, clientSecret: pushCfg.clientSecret,
  outerInstanceId: pushCfg.sandboxInstanceId, domain: pushCfg.domain, appKey: '', appSecret: '' };
const { token } = await fetchAppToken(cfg);
const trial = async (label, path, body) => {
  const r = await kingdeePost(cfg, token, path, {}, body);
  const errcode = r && (r.errcode ?? r.code);
  const msg = (r && (r.description_cn || r.description || r.msg || '')) || '';
  console.log(`${label.padEnd(34)} errcode=${String(errcode).padEnd(10)} ${String(msg).slice(0, 160)}`);
  return r;
};
console.log('=== 沙箱仓库写入能力探测 ===');
await trial('POST /bd/store 新建仓', '/jdy/v2/bd/store',
  { number: 'MES-BIN-TEST', name: 'MES仓位实验仓', is_allow_freight: true });
await trial('POST /bd/store 不带开关', '/jdy/v2/bd/store', { number: 'MES-BIN-TEST2', name: 'MES仓位实验仓2' });
const list = await kingdeeTryGet(cfg, token, '/jdy/v2/bd/store', { page: '1', page_size: '300' });
if (list.ok) {
  const hit = (list.data.rows || []).filter((s) => String(s.number || '').startsWith('MES-BIN'));
  console.log('\n新建结果:', hit.length ? hit.map((s) => `${s.number}(${s.name}) 启用仓位管理=${s.is_allow_freight}`).join(' / ') : '没建出来');
}
