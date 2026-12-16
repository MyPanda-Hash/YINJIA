// 现场单据的只读核对。确认账套，按项目编号逐张反查记录表，不按项目名称推断引用。
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
import { connect } from './_site.mjs'

export const scratch = new URL('../../../_scratch/rd-trial-1216/', import.meta.url)
export const panels = ['RD_APPROVAL','RD_PLAN','RD_ALKALINE','RD_DROP_PREC','RD_PROD_INFO']

export async function snapshot(site) {
  const {list,board,get} = site
  const data = {}
  for (const panel of panels) data[panel] = await list(panel)
  data.RD_PROGRESS = await board()
  const overview = await get('rdDevOverview')
  data.links = overview.products.filter(p=>p.立项文档编号).map(p=>[p.单据编号,p.立项文档编号])
  const flow = await get('rdFlow')
  assert.equal(flow.truncated,false)
  data.flow = flow.projects.map(p=>p.approvalNo).sort()
  assert.deepEqual(data.flow, data.RD_APPROVAL.map(d=>d.单据编号).sort())
  const refs = new Set([...data.RD_APPROVAL.map(d=>d.文档编号),...data.RD_PROGRESS.map(r=>r.项目编号)].filter(Boolean))
  data.refs = []
  for (const key of refs) {
    for(const r of await get('progress/dataSheets?code='+encodeURIComponent(key))) {
      data.refs.push([key,r.panelCode,r.docNo||r.code,r.status])
    }
  }
  return data
}

export function summary(data) {
  const counts = Object.fromEntries([...panels, 'RD_PROGRESS','flow','links','refs'].map(k=>[k,data[k].length]))
  console.log(counts, 'board ids', data.RD_PROGRESS.map(d=>d.id), 'refs',data.refs)
}

export async function save(name,data) {
  await mkdir(scratch,{recursive:true})
  await writeFile(new URL(name+'.json',scratch),JSON.stringify(data),{flag:'wx',mode:0o600})
}

if (process.argv[1]?.endsWith('_snapshot.mjs')) {
  const site = await connect('YJ')
  const data = await snapshot(site)
  summary(data)
  if (process.argv[2]==='--before') {
    assert.deepEqual(data.RD_PROGRESS.map(d=>+d.id).sort(),[1245,1246,1247,1248,1249,1252,1253,1254])
    assert.equal(data.RD_APPROVAL.length,21)
    assert.equal(data.RD_PLAN.length,7)
    assert.equal(data.refs.length,2)
    assert.equal(data.links.length,0)
    await save('before',data)
  }
  const test = await connect('YJ_TEST')
  console.log('YJ_TEST', (await test.list('RD_APPROVAL')).length, (await test.list('RD_PLAN')).length, (await test.board()).length)
}
