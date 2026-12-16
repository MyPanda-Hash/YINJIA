import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from '../../../frontend/node_modules/vite/dist/node/index.js'
import { performance } from 'node:perf_hooks'

const root = fileURLToPath(new URL('../../../frontend',import.meta.url)).replaceAll('\\','/')
const inventory = Array.from({length:75}, (_,i)=>({存货编码:'X'+i, 批号:'other'}))
inventory.push(...['PC0000','LOT2'].map(批号=>({存货编码:'M-12',存货名称:'测试料',批号,现存量:5,仓库:'A'})))
const photoDir=await mkdtemp(join(tmpdir(),'yinjia-workshop-files-'))
const photos = []
const stationRequests = []
let downloads = 0, uploadBytes = 0, storeMs = 0
const entry = `
import {createApp,h,ref} from 'vue'
import {createPinia,setActivePinia} from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import {i18n} from '/src/i18n/index.js'
const pinia=createPinia()
setActivePinia(pinia)
const {default:Other}=await import('/src/views/mobile/MobileOtherScan.vue')
const {default:Bom}=await import('/src/views/mobile/MobileWoBomSheet.vue')
const {useUserStore}=await import('/src/stores/user.js')
useUserStore().isAdmin=true
const {default:Photos}=await import('/src/views/modules/plan/procFlowCardPhotos.vue')
window.YjNative={scan:()=>window.__yjScanResult(location.hash==='#bom'?'0@GD-2026-10-0221@1002':'M-12|LOT2',true)}
const rows=ref([])
const app=createApp({render:()=>location.hash==='#bom'?h(Bom):location.hash==='#photos'?
 h(Photos,{cardNo:'LOCAL',seq:1,canEdit:true,photos:rows.value,onChanged:async()=>{rows.value=await(await fetch('/photo-list')).json()}}):h(Other,{side:'pick'})})
app.use(pinia).use(ElementPlus).use(i18n).mount('#app')
`
const fast = !process.argv.includes('--legacy')
let failNext = process.argv.includes('--reject-first')
const api = {name:'fixture',enforce:'pre',
 resolveId(id){if(id==='virtual:workshop-ui')return root+'/src/workshop-fixture.js'},
 load(id){if(id===root+'/src/workshop-fixture.js')return entry},
 configureServer(server){server.middlewares.use(async(req,res,next)=>{
   const url=req.url.split('?')[0]
   const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
   if(url==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset="utf-8"><div id="app"></div><script type="module" src="/@id/virtual:workshop-ui"></script>');return}
   if(url==='/stats')return json({stationRequests,downloads,uploadBytes})
   if(url==='/photo-list')return json(photos)
   if(!url.startsWith('/api/'))return next()
   const chunks=[];for await(const chunk of req)chunks.push(chunk)
   const data=Buffer.concat(chunks)
   const lines=[1,2].map(n=>({工单号:'GD-2026-10-0221',工单行号:n,行id:n,产品编码:'P'+n}))
   if(url.endsWith('/woBomSheet/lines'))return json({code:200,data:{list:lines}})
   if(url.endsWith('/woBomSheet/preview'))return json({code:200,data:{工单:lines[Number(new URL(req.url,'http://localhost').searchParams.get('lineNo'))-1],可打印:true,预览标识:'local-only',纸面:{标题:'测试清单',列:[{标签:'物料编码',键:'物料编码'}]},明细:[{物料编码:'M-12'}]}})
   if(url.endsWith('/woBomSheet/print')){stationRequests.push(JSON.parse(data));return json({code:200,data:{queued:true,cached:0}})}
   if(url.endsWith('/queryFormDataList')){
     const cfg=JSON.parse(data)
     const hits=cfg.panelCode==='STOCK_PICK'?inventory.filter(r=>r.存货编码===cfg.condition._itemCode):[]
     return json({code:200,data:{list:hits.slice((cfg.pageNo-1)*cfg.pageSize,cfg.pageNo*cfg.pageSize),totalSize:hits.length}})
   }
   if(url.endsWith('/attachment/upload')){
     if(failNext){failNext=false;res.statusCode=503;return json({code:503,message:'fixture unavailable'})}
     const start=performance.now();const id=photos.length+1
     const incoming=new Response(data,{headers:{'Content-Type':req.headers['content-type']}})
     const file=(await incoming.formData()).get('file')
     await writeFile(join(photoDir,String(id)),Buffer.from(await file.arrayBuffer()))
     photos.push({id,fileName:file.name});uploadBytes+=file.size;storeMs+=performance.now()-start
     return json({code:200,data:{files:photos,...(fast?{uploadedId:id}:{})}})
   }
   if(url.endsWith('/download')){downloads++;res.end(await readFile(join(photoDir,url.split('/').at(-2))));return}
   return json({code:200,data:{list:[]}})
 })}}
const server=await createServer({root,cacheDir:join(photoDir,'cache'),plugins:[api],server:{host:'127.0.0.1',port:54238,strictPort:true,open:false,hmr:false}})
await server.listen()
console.log('http://127.0.0.1:54238/fixture')
async function close() {
  await server.close()
  await rm(photoDir,{recursive:true,force:true})
}
process.once('SIGINT',close)
process.once('SIGTERM',close)
