// Read-only follow-up to qc-status.mjs. Run from the project root.
// The first five records in the same sorted difference were checked at 09:35.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

const { login, api } = await import(pathToFileURL(resolve('tools/archive/_qc-insp-verify-20261106/_lib.mjs')))
const base = readFileSync('tools/archive/_release-162-20261217/_external.py', 'utf8').match(/^site = "([^"]+)\/"$/m)[1]
const panel = 'QC_INSP_REC'
const detail = panel + '_DETAIL'
const text = x => String(x ?? '').trim()
const id = r => text(r.检验数据记录单号)
const sum = (rows, fn) => rows.reduce((total,r)=>fn(r).map((v,i)=>v+total[i]),[0,0,0,0])
const tally = rows => sum(rows,r=>{
  const done = r.检验状态 === '已完成检验'
  return [1, +done, +(done && ['是','合格'].includes(r.是否合格)), +(done && ['否','不合格'].includes(r.是否合格))]
})
const checked = r => { assert(r.code===200); return r.data }
let step = 'login'
async function check() {
  const {token,user}=await login(base,{factory:'YJ'})
  assert(user.factory==='YJ')
  const {getJson,postJson}=api(base,token)
  const get=async path=>checked(await getJson('/api/'+path))
  assert((await get('auth/userinfo')).factory==='YJ')
  const build=await get('build')
  assert(build.indexChunk.endsWith('index-D8x_zdiM.js'))
  console.log('YJ',build.serverTime,build.indexChunk)
  const page=async (panelCode,pageNo=1)=>checked(await postJson('/api/px/queryFormDataList',{
    panelCode,condition:panelCode===detail?{_statusScope:'all'}:{},pageSize:150,pageNo
  }))
  step='consistent documents, detail and summary totals'
  const docs=await page(panel)
  const active=new Set(docs.list.map(r=>text(r.编号||r.单据编号)))
  const rows=(await page(detail)).list.concat((await page(detail,2)).list)
  const summary=await get('qc/materialSummary?panelCode='+detail)
  const gap=rows.filter(r=>!active.has(id(r)))
  const totals=sum(summary,r=>[r.记录数,r.已完成检验,r.合格,r.不合格].map(Number))
  assert(Number(docs.totalSize)===121 && active.size===121 && !active.has(''))
  assert(new Set(rows.map(id)).size===153 && gap.length===32 && rows.every(r=>id(r)))
  assert.deepEqual(totals,[153,91,81,10])
  assert.deepEqual(tally(rows),totals)
  assert.deepEqual(tally(gap),[32,0,0,0])
  console.log('summary',totals,'detail',tally(rows),'active',tally(rows.filter(r=>active.has(id(r)))),'difference',tally(gap))
  step='remaining void flags'
  let checks=0, canceled=0, unknown=0
  for(const row of gap.slice(5)) {
    await wait(800)
    const result=await get('px/qc/docStatus?panel='+panel+'&no='+encodeURIComponent(id(row)))
    assert(result.panel===panel && text(result.no)===id(row))
    checks++
    if(result.canceled===true) canceled++
    else if(result.canceled!==false) unknown++
  }
  console.log('additionalChecks',checks,'confirmedCanceled',canceled,'notCanceled',checks-canceled-unknown,'unknown',unknown)
  step='check for changes during the read'
  const rowsAfter=(await page(detail)).list.concat((await page(detail,2)).list)
  const docsAfter=await page(panel)
  assert(Number(docsAfter.totalSize)===121 && docsAfter.list.every(r=>active.has(text(r.编号||r.单据编号))))
  assert.deepEqual(rows.map(id),rowsAfter.map(id))
  assert.deepEqual(tally(rowsAfter),totals)
  console.log('stable',true,'end',(await get('build')).serverTime)
}
check().catch(()=>{console.error('Read-only check stopped at',step); process.exitCode=1})
