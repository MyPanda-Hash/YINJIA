const en = (await import('file:///D:/workspace/yinjia/frontend/src/i18n/locales/en.js')).default
const ja = (await import('file:///D:/workspace/yinjia/frontend/src/i18n/locales/ja.js')).default

const keys = [
  '按工单号查行 → 选一行 → 切「组装 / 混料」→ 预览 → 打印',
  '扫工单码 / 输工单号',
  '扫工单码 → 选产品行 → 选「组装物料表 / 混料物料表」→ 预览 → 打印',
  '组装物料表',
  '混料物料表',
]
for (const k of keys) {
  console.log(JSON.stringify(k), '=> en:', JSON.stringify(en.biz?.[k]), ' ja:', JSON.stringify(ja.biz?.[k]))
}
console.log('en biz 大概键数:', Object.keys(en.biz || {}).length)
