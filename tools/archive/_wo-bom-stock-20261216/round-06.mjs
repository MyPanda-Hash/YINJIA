const task = await useTaskSpace('wo-bom-tree-1216')
const page = task.page('p1')
for(const [locale,header] of [['English (en)','On hand'],['日本語 (ja)','現在庫数'],['简体中文','当前库存']]){
await page.waitForSelector('text="'+locale+'"')
await page.click('text="'+locale+'"')
await page.waitForFunction(t=>[...document.querySelectorAll('.materials thead')].filter(el=>el.innerText.includes(t)).length===2,header,{timeout:4500})
console.log(await page.evaluate(()=>[document.querySelector('.materials thead').innerText.replace(/\s+/g,' '),document.querySelector('.materials .stock')?.title]))
if(locale!=='简体中文'){
const button=(await page.snapshot()).split('\n').find(l=>/Switch language|言語切替/.test(l))
await page.click('@'+button.match(/ref=(\d+)/)[1])
}
}
await page.goto('http://localhost:5173/?mobile=1#/m')
await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet')
await page.waitForFunction(()=>document.querySelector('.wbs-table tbody tr') || location.hash.includes('login'),undefined,{timeout:7000}).catch(()=>{})
console.log(await page.evaluate(()=>({
 hash:location.hash,
 count:document.querySelectorAll('.wbs-table tbody tr.el-table__row').length,
 tabs:document.querySelectorAll('.wbs-tabs, .scheduled-bom').length,
 header:document.querySelector('.wbs-card')?.innerText.slice(0,180),
 login:document.body.innerText.slice(0,36)
})))
console.log((await page.snapshot()).split('\n').filter(l=>/展开当前行|选择当前行|清空筛选/.test(l)).slice(0,3))
