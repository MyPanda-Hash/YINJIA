import {task,page,pick,line,report,assert,capture} from './common.mjs'

await page.click(line('gl','0.625')+' .el-checkbox')
await pick('gl','3.125')
await page.waitForFunction(()=>document.querySelector('.gl-foot')?.innerText.includes('3.625') && !document.querySelector('.el-message'))
const view=await report('gl')
assert.deepEqual(view.rows.map(r=>r.checked),[false,true,true])
await capture('merge')
await page.click('loc=role:button[name="确定合单生单"]')
await page.waitForFunction(()=>window.demo.posts.length===4 || window.demo.errors.length)
const {posts}=await report('gl')
assert.equal(posts[3].overRatio,0.2)
assert.deepEqual(posts[3].docs.flatMap(d=>d.lines.map(l=>[l.lineKey,l.qty])),[['DEMO-A#7@1',3.125],['DEMO-B#8',0.5]])
console.log((await page.snapshot()).split('\n').filter(s=>/3.625|已合单/.test(s)))
