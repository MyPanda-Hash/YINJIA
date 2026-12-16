// 仅处理截图中的 8 行。经 MES 业务按钮逐单软删，每单独立提交。写入前核对原始快照和备份日志。
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {connect} from './_site.mjs'
import {snapshot,summary,panels,scratch} from './_snapshot.mjs'

const original = await readFile(new URL('before.json',scratch))
assert.equal(createHash('sha256').update(original).digest('hex'),
  '0198a112b4dbed529ef40294562ec4bf5dc2082232a0344293693ef9c4d6f047')
const before = JSON.parse(original)
// 立项单号、实施计划、项目控制编号、行 ID、可作废的测试记录。
// 0032 的实施计划以立项单号作项目编号。0017 同号两行。0019 已提出删除申请。
const groups = [
  ['LXA-2026-11-0019','LXB-2026-11-0005','C-11220261117',[1247]],
  ['LXA-2026-11-0011','LXB-2026-11-0002','LSKH0120261110',[1246]],
  ['LXA-2026-11-0017','LXB-2026-11-0009','C-9520261117',[1248,1249]],
  ['LXA-2026-11-0031','LXB-2026-11-0010','C-9520261123',[1253]],
  ['LXA-2026-11-0032','LXB-2026-12-0001','LXA-2026-11-0032',[1254]],
  ['LXA-2026-11-0009','LXB-2026-11-0001','B-8520261109',[1245],['RD_ALKALINE','PH-2026-11-0002']],
  ['LXA-2026-11-0013','LXB-2026-11-0012','B-9720261113',[1252],['RD_DROP_PREC','DP-2026-11-0001']],
]
const operations = groups.flatMap(([app,plan,key,ids,sheet]) => {
  const a = before.RD_APPROVAL.find(d=>d.单据编号===app)
  assert.ok(a && (a.文档编号===key || a.单据编号===key))
  assert.ok(before.RD_PLAN.some(d=>d.单据编号===plan && d.文档编号===key))
  assert.deepEqual(before.RD_PROGRESS.filter(d=>d.项目编号===key && d.说明===key).map(d=>Number(d.id)),ids)
  return [sheet,['RD_PLAN',plan],['RD_APPROVAL',app]].filter(Boolean)
})
assert.equal(new Set(operations.map(([,no])=>no)).size,16)
const keyOf = d=>d.单据编号
const byNo = (data,panel,no)=>data[panel].find(d=>keyOf(d)===no)
const targets = new Set(operations.map(([,no])=>no))
const check = (data,after=false) => {
  summary(data)
  assert.equal(data.links.length,0)
  for(const panel of panels) {
    const retained = before[panel].filter(d=>!targets.has(keyOf(d)))
    const rows = after ? data[panel] : data[panel].filter(d=>!targets.has(keyOf(d)))
    assert.deepEqual(rows.map(keyOf).sort(),retained.map(keyOf).sort(),panel+' 保留清单')
    for(const d of rows) assert.ok(d.单据状态===byNo(before,panel,keyOf(d)).单据状态, panel+' 保留单状态改变')
  }
  for (const [panel,no] of operations) {
    const row=byNo(data,panel,no)
    if (row) assert.ok(JSON.stringify(row)===JSON.stringify(byNo(before,panel,no)),no+' 已变更')
  }
  for (const r of data.RD_PROGRESS) {
    assert.ok(before.RD_PROGRESS.some(b=>b.id===r.id && b.项目编号===r.项目编号 && b.项目名称===r.项目名称))
  }
  for (const ref of data.refs) assert.ok(before.refs.some(r=>JSON.stringify(r)===JSON.stringify(ref)))
  if (after) {
    assert.equal(data.RD_PROGRESS.length,0)
    assert.equal(data.refs.length,0)
    assert.equal(data.flow.length,14)
  }
}
const site=await connect('YJ')
await site.checkBackup()
const data=await snapshot(site)
check(data,process.argv[2]==='--verify')
const pending=operations.filter(([p,no])=>byNo(data,p,no))
console.log('pending',pending.map(([,no])=>no))
if(process.argv[2]==='--apply-20261216' && pending.length) {
  for(const [panelCode,no] of pending) {
    const row=(await site.list(panelCode)).find(d=>keyOf(d)===no)
    assert.ok(row && row.编号===no && JSON.stringify(row)===JSON.stringify(byNo(before,panelCode,no)),no+' 已变更')
    let buttonName='删除'
    if (panelCode==='RD_APPROVAL') {
      const plans=await site.list('RD_PLAN')
      assert.ok(!plans.some(p=>[no,row.文档编号].includes(p.文档编号)))
      for(const code of new Set([no,row.文档编号])) {
        assert.equal((await site.get('progress/dataSheets?code='+encodeURIComponent(code))).length,0)
      }
      if (row.单据状态==='删除申请中') {
        assert.equal(no,'LXA-2026-11-0019')
        buttonName='删除审批通过'
      }
    }
    const response=await site.postJson('/api/px/callButton',{
      panelCode,buttonName,formData:{编号:no,审批意见:'清理已确认的试用立项及关联单据'}
    })
    assert.equal(response.code,200,response.message)
    assert.equal(response.data.编号,no)
    assert.equal(response.data.单据状态,'已作废')
    console.log('已作废',panelCode,no,buttonName)
  }
  check(await snapshot(site),true)
}
