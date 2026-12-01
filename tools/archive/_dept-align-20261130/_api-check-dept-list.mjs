// 只读验证:走服务器 8090 的现役接口,看「基础数据 > 部门」面板实际列出的部门
// 用法: node _api-check-dept-list.mjs [YJ|YJ_TEST] [http://36.140.66.163:8090]
const [factory = 'YJ', base = 'http://36.140.66.163:8090'] = process.argv.slice(2);

const loginRes = await fetch(`${base}/api/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456', factory }),
});
const login = await loginRes.json();
const token = login?.data?.token;
if (!token) { console.error('登录失败:', JSON.stringify(login).slice(0, 300)); process.exit(1); }

const listRes = await fetch(`${base}/api/px/queryFormDataList`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ panelCode: 'DEPT', condition: {}, pageNo: 1, pageSize: 100 }),
});
const data = (await listRes.json()).data || {};
// DEPT 是 doc 型面板:表头 1 行 + 明细 detail.dept 才是部门行
const detail = data.list?.[0]?.detail?.dept || data.list || [];
console.log(`[${factory}] totalSize=${data.totalSize} 明细行数=${detail.length}`);
for (const r of detail) console.log(`  ${r['部门编码']}\t${r['部门名称']}\t${r['状态'] ?? ''}`);
