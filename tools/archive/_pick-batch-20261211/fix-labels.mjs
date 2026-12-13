// 一次性批量替换(2026-12-11):把「第几批 / 第几轮 / 已提交 N 次」这类不能直接拼数字的文案
// 统一改成 `tt('第{n}批').replace('{n}', n)` 的既有占位符写法(与 ErpIntegConfig / OrgAdmin 同款)。
// 用 node 跑,避免 PowerShell 把中文/反引号弄坏。
import { readFileSync, writeFileSync } from 'node:fs'

const files = [
  'D:/workspace/yinjia/frontend/src/views/mobile/MobilePickCreate.vue',
  'D:/workspace/yinjia/frontend/src/views/mobile/MobilePickList.vue',
  'D:/workspace/yinjia/frontend/src/views/mobile/MobilePickDoc.vue',
]

const rules = [
  // 列表 / 用料表批次标
  ['{{ tt(\'第几批\') }}{{ b.批次号 }}', "{{ tt('第{n}批').replace('{n}', String(b.批次号 || 1)) }}"],
  ['{{ tt(\'第几批\') }}{{ r.批次号 }}', "{{ tt('第{n}批').replace('{n}', String(r.批次号 || 1)) }}"],
  ['{{ tt(\'第几批\') }}{{ d.批次号 }}', "{{ tt('第{n}批').replace('{n}', String(d.批次号 || 1)) }}"],
  ['{{ tt(\'第几批\') }}{{ doc.批次号 }}', "{{ tt('第{n}批').replace('{n}', String(doc.批次号)) }}"],
  ['{{ tt(\'第几轮\') }}{{ r.轮次 }}', "{{ tt('第{n}轮').replace('{n}', String(r.轮次 || 1)) }}"],
  // 顶部提示 / 卡片文案(模板字符串里)
  ["`${tt('已生成')} ${d.领料单号 || ''} · ${tt('第几批')}${d.批次号 || 1}`",
    "`${tt('已生成')} ${d.领料单号 || ''} · ${tt('第{n}批').replace('{n}', String(d.批次号 || 1))}`"],
  ["`${tt('已领')} ${got}/${need}${times > 0 ? ' · ' + tt('已提交') + times + tt('次') : ''}`",
    "`${tt('已领')} ${got}/${need}${times > 0 ? ' · ' + tt('已提交{n}次').replace('{n}', String(times)) : ''}`"],
  ['· {{ tt(\'已提交\') }}{{ doc.已提交次数 }}{{ tt(\'次\') }}',
    "· {{ tt('已提交{n}次').replace('{n}', String(doc.已提交次数)) }}"],
  ['{{ rounds.length ? rounds.filter((r) => !r.作废).length : 0 }} {{ tt(\'次\') }}',
    "{{ tt('已提交{n}次').replace('{n}', String(rounds.length ? rounds.filter((r) => !r.作废).length : 0)) }}"],
]

for (const f of files) {
  let t = readFileSync(f, 'utf8')
  let n = 0
  for (const [from, to] of rules) {
    if (t.includes(from)) { t = t.split(from).join(to); n++ }
  }
  writeFileSync(f, t, 'utf8')
  console.log(`${f.split('/').pop()}: replaced ${n} pattern(s)`)
}
