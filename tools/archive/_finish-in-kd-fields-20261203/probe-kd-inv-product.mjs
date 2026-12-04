// 探针(只读):金蝶真实账套「产品入库单」inv_product 的字段全集 / 张数 / 详情子表键
// 用法: node tools/archive/_finish-in-kd-fields-20261203/probe-kd-inv-product.mjs
// 只发出 GET 请求,不写金蝶、不写 MES 库。
import { readFileSync } from 'node:fs';
import { fetchAppToken, kingdeeGet } from '../../../deploy/kingdee-client.mjs';

const cfg = JSON.parse(readFileSync(new URL('../../../deploy/config.json', import.meta.url), 'utf8'));
const kd = cfg.kingdee;
const { token } = await fetchAppToken(kd);
console.log('账套 outerInstanceId =', kd.outerInstanceId, '| domain =', kd.domain);

const LIST = '/jdy/v2/scm/inv_product';
const l1 = await kingdeeGet(kd, token, LIST, { page: '1', page_size: '1' });
console.log('总张数 count =', l1.count, '| 顶层键 =', Object.keys(l1).join(','));
const aud = await kingdeeGet(kd, token, LIST, { bill_status: 'C', page: '1', page_size: '1' });
console.log('已审核 count =', aud.count);

const l3 = await kingdeeGet(kd, token, LIST, { page: '1', page_size: '3' });
const rows = l3.rows || [];
console.log('\n列表行键(' + Object.keys(rows[0] || {}).length + '):', Object.keys(rows[0] || {}).join(', '));
console.log('列表样例:', JSON.stringify(rows[0], null, 1));

const id = rows[0].id;
for (const p of [LIST + '_detail', LIST]) {
  try {
    const d = await kingdeeGet(kd, token, p, { id });
    const keys = Object.keys(d);
    console.log(`\n详情 ${p} → ${keys.length} 键:`, keys.join(', '));
    for (const [k, v] of Object.entries(d)) {
      if (Array.isArray(v) && v.length) {
        console.log(`  子表 ${k}(${v.length} 行)键(${Object.keys(v[0]).length}):`, Object.keys(v[0]).join(', '));
      }
    }
    console.log('详情样例(截断):', JSON.stringify(d).slice(0, 2500));
    break;
  } catch (e) {
    console.log(`详情 ${p} 失败: ${e.message}`);
  }
}
