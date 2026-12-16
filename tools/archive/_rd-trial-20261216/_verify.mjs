import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {connect} from './_site.mjs'
import {snapshot,summary,scratch,panels} from './_snapshot.mjs'

const site=await connect('YJ')
await site.checkBackup()
const data=await snapshot(site)
summary(data)
const original=JSON.parse(await readFile(new URL('before.json',scratch),'utf8'))
const keep = {RD_APPROVAL:14, RD_PLAN:0, RD_ALKALINE:3, RD_DROP_PREC:0, RD_PROD_INFO:9}
for(const panel of panels) {
  assert.equal(data[panel].length,keep[panel])
  const removed=original[panel].filter(d=>!data[panel].some(n=>n.单据编号===d.单据编号)).map(d=>d.单据编号)
  const changed=data[panel].filter(d=>{
    const prev=original[panel].find(n=>d.单据编号===n.单据编号)
    return !prev || JSON.stringify(prev)!==JSON.stringify(d)
  })
  console.log(panel,'removed',removed,'retained',data[panel].length,'changed',changed.map(d=>d.单据编号))
  assert.equal(changed.length,0)
}
assert.equal(data.flow.length,14)
assert.equal(data.RD_PROGRESS.length,0)
assert.equal(data.refs.length,0)
const test=await connect('YJ_TEST')
const sizes=[(await test.list('RD_APPROVAL')).length,(await test.list('RD_PLAN')).length,(await test.board()).length]
assert.deepEqual(sizes,[10,4,6])
console.log('YJ_TEST',sizes,'PASS')
