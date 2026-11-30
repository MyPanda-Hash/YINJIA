// 验证「领料部门」后端能力(2026-11-30):临时实例 8092 + 本地测试账套
const BASE = 'http://127.0.0.1:8092';
const log = (...a) => console.log(...a);

async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* ignore */ }
  return { status: res.status, json, text };
}

const lr = await api('/api/auth/login', { method: 'POST', body: { userName: 'admin', password: '123456', factory: 'YJ_TEST' } });
const token = lr.json?.data?.token;
log('登录:', lr.status, '账套=', lr.json?.data?.user?.factory);

const depts = await api('/api/px/mobilePick/depts', { token });
log('\n1) 部门下拉(组织架构 bs_dept):', depts.json?.data?.length, '个;前 3:', (depts.json?.data || []).slice(0, 3).map((d) => d['编码'] + '/' + d['名称']).join('  '));

const gen = await api('/api/px/mobilePick/create/batch', {
  method: 'POST', token,
  body: { items: [{ woNo: 'GD-2026-11-0007', line: 5, kind: '组装' }], 打印: true },
});
const row = (gen.json?.data?.['成功'] || [])[0];
const d0 = gen.json?.data?.['成功']?.[0];
log('\n2) 生成(组装):', gen.status, '单号=', d0?.['领料单号'], '台账id=', d0?.id, '重复=', d0?.['重复']);
log('   打印载荷.标题      =', d0?.['打印']?.['标题']);
log('   打印载荷.领料部门  =', JSON.stringify(d0?.['打印']?.['领料部门']));
log('   打印载荷.明细行数  =', d0?.['打印']?.['明细']?.length);
if ((gen.json?.data?.['失败'] || []).length) log('   失败:', JSON.stringify(gen.json.data['失败']));

const docId = d0?.id;
if (!docId) process.exit(1);

const doc1 = await api('/api/px/mobilePick/doc?id=' + docId, { token });
log('\n3) /doc: 编码=', doc1.json?.data?.['领料部门'], '名称=', doc1.json?.data?.['领料部门名称']);

const set = await api('/api/px/mobilePick/dept', { method: 'POST', token, body: { id: docId, 部门编码: 'BM00019' } });
log('\n4) 改部门→BM00019:', set.status, JSON.stringify(set.json?.data));

const doc2 = await api('/api/px/mobilePick/doc?id=' + docId, { token });
log('\n5) 改完再读 /doc: 编码=', doc2.json?.data?.['领料部门'], '名称=', doc2.json?.data?.['领料部门名称']);

const rep = await api('/api/px/mobilePick/reprint', { method: 'POST', token, body: { id: docId } });
const payload = rep.json?.data?.['打印'] || rep.json?.data?.['纸面'] || rep.json?.data;
log('   补打印载荷.领料部门 =', JSON.stringify(payload?.['领料部门']), '(reprint', rep.status + ')');

const bad = await api('/api/px/mobilePick/dept', { method: 'POST', token, body: { id: docId, 部门编码: 'NOT-EXIST' } });
log('\n6) 非法部门:', bad.status, bad.json?.message);

const back = await api('/api/px/mobilePick/dept', { method: 'POST', token, body: { id: docId, 部门编码: 'BM00016' } });
log('7) 改回 1号车间:', back.status, JSON.stringify(back.json?.data));
log('\n台账 id =', docId, '(提交未执行)');
