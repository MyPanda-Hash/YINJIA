const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
const url='http://36.140.66.163:8090'
if(new URL(await page.url()).origin===url) await page.reload()
await page.goto(url+'/#/panelx/list/RD_SAMPLE_EXT?docNo=A-26121401')
await page.waitForFunction(()=>document.querySelectorAll('.sg-table .sg-td textarea').length>0||location.hash.startsWith('#/login'),undefined,{timeout:17000}).catch(()=>{})
const state=await page.evaluate(()=>[location.hash,JSON.parse(localStorage.getItem('mes_factory')||'null')?.code,document.querySelector('script[src*="/assets/index-"]')?.getAttribute('src')])
console.log(state)
if(new URL(await page.url()).origin!==url||state[0].startsWith('#/login')||state[1]!=='YJ')throw Error('需要正式账套只读会话')
const api=async (path,body)=>page.evaluate(async ([path,body])=>{
const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.getItem('mes_token')},body:body?JSON.stringify(body):undefined})
const {code,data,message}=await res.json()
if(code!==200&&!data) return {code,message}
return data
},[path,body])
const ids=[['RD_SAMPLE_EXT','A-26121401'],['QC_INSP','IJ-2026-12-0028']]
const query=(panelCode,no)=>api('px/queryFormDataList',{panelCode,keyword:no,condition:{},pageNo:1,pageSize:5})

const doc=(await query(...ids[0])).list?.find(r=>r.编号===ids[0][1])
const keys=['产品整体规格','炭棒规格','样品数量','组装要求','产品功能','背景','性能要求','配方及工艺要求']
const apiValues=doc?.detail?.items?.flatMap(r=>keys.map(k=>String(r[k]??'')))
const paper=await page.evaluate(()=>({no:document.querySelector('.sg-table .as-docno-input input')?.value,values:[...document.querySelectorAll('.sg-table .sg-td textarea')].map(e=>e.value)}))
console.log('sample',paper.no,paper.values.map(x=>x.length),'API match',JSON.stringify(apiValues)===JSON.stringify(paper.values),doc?.detail?.items?.map(x=>x.id))
const qc=(await query(...ids[1])).list?.find(r=>r.编号===ids[1][1])
const trail=await api('px/getApprovalHistory?panelCode=QC_INSP&code='+ids[1][1])
console.log('QC',qc?.编号,qc?.审批状态,trail?.map(t=>[t.action,t.result,t.nodeNo,t.operator==='cyx',t.createTime,t.selfAudit]))
await page.goto(url+'/#/panelx/list/QC_INSP?docNo=IJ-2026-12-0028')
await page.waitForFunction(()=>document.body.innerText.includes('IJ-2026-12-0028')&&document.body.innerText.includes('审批中'),undefined,{timeout:10000}).catch(()=>{})
const qcUI=await page.evaluate(()=>[document.querySelector('.doc-chip')?.textContent.trim(),document.body.innerText.includes('审批中'),[...document.querySelectorAll('.field-readonly')].filter(e=>e.textContent.trim()==='IJ-2026-12-0028').length])
console.log(qcUI)
if(!qcUI[0]?.includes('IJ-2026-12-0028')||!qcUI[1]||!qcUI[2]||state[2]?.includes('DWl7Xi0s'))throw Error('Check QC panel and active bundle')
if(paper.no!=='A-26121401'||paper.values.length!==16||paper.values.filter(Boolean).length!==14||JSON.stringify(apiValues)!==JSON.stringify(paper.values)||trail?.length!==1||trail[0].action!=='SUBMIT'||trail[0].result!=='PENDING'||trail[0].nodeNo!==1||trail[0].operator!=='cyx')throw Error('check returned values')
console.log('PASS')
