const task = await useTaskSpace('pick-main-material-20261104-rd-local-2126')
const page = task.page('p1')
const snap = await page.snapshot({scope:'full_page'})
if(!snap.includes('button "YINJIA-MES·测试库"') || !await page.evaluate(()=>location.origin==='http://localhost:5173' && location.hash.split('?')[0]==='#/panelx/list/RD_APPROVAL')) throw Error('本地立项测试账套校验失败')

await page.fill('input[placeholder="单据编号/文档编号模糊匹配"]','KH')
await page.click('loc=role:button[name="查询"]')
await page.waitForFunction(()=>[...document.querySelectorAll('.el-message')].some(e=>/已跳转到|未查询到|失败/.test(e.innerText)),undefined,{timeout:9000}).catch(()=>{})
console.log(await page.evaluate(()=>({msg:[...document.querySelectorAll('.el-message')].map(e=>e.innerText),number:[...document.querySelectorAll('.as-panel-RD_APPROVAL .as-info-row')].find(e=>e.innerText.includes('立项编号'))?.innerText,nav:document.body.innerText.match(/第 [0-9]+\/[0-9]+/)?.[0]})))
