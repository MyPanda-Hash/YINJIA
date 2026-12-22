// Run from the project root. Existing application login, public read-only query methods only.
// All document, supplier, material and operator identifiers stay in memory.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'

const { login, api } = await import(pathToFileURL(resolve('tools/archive/_qc-insp-verify-20261106/_lib.mjs')))
const base = readFileSync('tools/archive/_release-162-20261217/_external.py', 'utf8').match(/^site = "([^"]+)\/"$/m)[1]
const asText = x => String(x ?? '').trim()
const docKey = r => asText(r.编号 || r.单据编号)
const detailKey = r => asText(r.检验数据记录单号)
const approved = r => r.检验状态 === '已完成检验'
const add = (a, b) => a.map((v, i) => v + b[i])
const zero = () => [0,0,0,0]
const material = r => JSON.stringify([asText(r.物料编码),asText(r.物料名称)])
const stats = r => [1,+approved(r),+(approved(r) && ['合格','是'].includes(r.是否合格)),+(approved(r) && ['不合格','否'].includes(r.是否合格))]
function aggregate(rows, calc) {
  let total = zero()
  const byMaterial = new Map()
  for (const r of rows) {
    const values = calc(r)
    const key = material(r)
    total = add(total, values)
    byMaterial.set(key,add(byMaterial.get(key) || zero(),values))
  }
  return {total,byMaterial}
}
function period(row) {
  const precise = asText(row.asp_time1 || row.创建时间 || row.制单时间).replace('T',' ')
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.test(precise)) return precise >= '2026-12-15 13:30:43' ? 'after' : 'before'
  const date = asText(row.单据日期).slice(0,10)
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return 'unknown'
  // Both normal creation paths set the document date to LocalDate.now().
  // Keep Dec 15 separate, as the document date cannot establish a cutover time.
  return date === '2026-12-15' ? 'cutoverDay' : date > '2026-12-15' ? 'after' : 'before'
}
let step = 'start'
const sample = (bucket, key) => bucket[key] ??= {n:0, blank:0}
const output = (label, obj) => console.log(label,JSON.stringify(obj))
const checked = r => { assert(r.code === 200); return r.data }
async function inspect(factory) {
  step = 'login'
  const {token,user} = await login(base,{factory})
  assert(user.factory === factory)
  const {getJson,postJson} = api(base,token)
  const get = async path => { await wait(160); return checked(await getJson('/api/'+path)) }
  assert((await get('auth/userinfo')).factory === factory)
  const build = await get('build')
  assert(build.indexChunk.endsWith('index-D8x_zdiM.js'))
  output(factory,{time:build.serverTime,entry:build.indexChunk})
  const query = async (panelCode,condition={},pageNo=1,countOnly=false) => {
    await wait(180)
    return checked(await postJson('/api/px/queryFormDataList',{panelCode,condition,pageNo,pageSize:150,countOnly}))
  }
  async function readRows(panel,condition={}) {
    const initial = await query(panel,condition)
    const rows = initial.list.slice()
    const n = Number(initial.totalSize)
    assert(n <= 450)
    for(let p=2;rows.length<n && p<=9;p++) {
      const result = await query(panel,condition,p)
      assert(Number(result.totalSize)===n && result.list.length)
      rows.push(...result.list)
    }
    assert(rows.length===n)
    return rows
  }
  for (const panel of ['QC_INSP_REC','QC_SELF_INSP_REC']) {
    step = 'read lists'
    const detail = panel+'_DETAIL'
    const docs = await readRows(panel)
    const rows = await readRows(detail,{_statusScope:'all'})
    const baseCount = panel === 'QC_INSP_REC' ? (await query(detail,{},1,true)).totalSize : rows.length
    const summary = await get('qc/materialSummary?panelCode='+detail)
    const ids = new Set(docs.map(docKey))
    const inDetail = new Set(rows.map(detailKey))
    const gap = [...inDetail].filter(k=>!ids.has(k) && k)
    const missing = [...ids].filter(k=>!inDetail.has(k))
    const raw = aggregate(rows,stats)
    const listed = aggregate(summary,r=>[r.记录数,r.已完成检验,r.合格,r.不合格].map(Number))
    const keys = new Set([...raw.byMaterial.keys(),...listed.byMaterial.keys()])
    const unmatched = [...keys].filter(k=>JSON.stringify(raw.byMaterial.get(k))!==JSON.stringify(listed.byMaterial.get(k)))
    const active = aggregate(rows.filter(r=>ids.has(detailKey(r))),stats)
    let canceled = 0, sampledForCancel = 0
    if (panel==='QC_INSP_REC') {
      step = 'void status'
      for(const id of gap.slice(0,5)) {
        const st = await get('px/qc/docStatus?panel='+panel+'&no='+encodeURIComponent(id))
        canceled+= +(st.canceled===true)
        sampledForCancel++
      }
    }
    output(panel,{documents:docs.length,uniqueDocs:ids.size,defaultDetail:baseCount,
      allDetail:raw.total,uniqueDetail:inDetail.size,detailKeyMissing:rows.filter(r=>!detailKey(r)).length,
      summary:listed.total,groups:summary.length,mismatchedGroups:unmatched.length,detailWithinDocuments:active.total,
      detailOnly:gap.length,docOnly:missing.length,sampledForCancel,canceled})
    step = 'inspector sample'
    const counts = {}, sampled = {}, precise = docs.filter(r=>r.asp_time1 || r.创建时间 || r.制单时间).length
    const pool = new Map()
    for(const row of docs) {
      const era=period(row), state=['草稿','审批中','已审核','待批准'].includes(row.单据状态)?row.单据状态:'other'
      const key = era+'-'+state
      const stat = sample(counts,key)
      stat.n++
      if (!asText(row.检验人)) stat.blank++
      const pick = pool.get(key) || []
      if (pick.length<(era==='after'?2:1)) pick.push(row)
      pool.set(key,pick)
    }
    output('documentGroups',{precise,mapped:docs.filter(r=>Object.hasOwn(r,'检验人')).length,counts})
    for(const [key,records] of pool) {
      const test = sampled[key]={n:0,noSubmit:0,noSubmitBlank:0,submit:0,since156:0,same:0,blank:0,other:0}
      for(const row of records) {
        const hist = await get('px/getApprovalHistory?panelCode='+panel+'&code='+encodeURIComponent(docKey(row)))
        const submit = hist.filter(r=>r.action==='SUBMIT').at(-1)
        const signature = asText(row.检验人)
        test.n++
        if (!submit) {
          test.noSubmit++
          test.noSubmitBlank+= +!signature
        } else {
          test.submit++
          test.since156+= +(asText(submit.createTime)>='2026-12-15 13:30:43')
          if (!signature) test.blank++
          else if ([submit.operator,submit.operatorName].map(asText).includes(signature)) test.same++
          else test.other++
        }
      }
    }
    output('samples',sampled)
  }
}
try {
  console.log('UTC',new Date().toISOString())
  for(const factory of ['YJ','YJ_TEST']) await inspect(factory)
} catch {
  console.error('Read-only check stopped at',step)
  process.exitCode=1
}
