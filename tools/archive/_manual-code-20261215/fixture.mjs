// 从仓库根目录运行。仅供本机核对手输编码，不连接业务接口。
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { createServer } = await import(pathToFileURL(resolve('frontend/node_modules/vite/dist/node/index.js')))
const root = resolve('frontend').replaceAll('\\', '/')
const ui = `
import {createApp,h} from 'vue'
import {createPinia,setActivePinia} from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import {i18n} from '/src/i18n/index.js'
const pinia = createPinia()
setActivePinia(pinia)
const {default: Other} = await import('/src/views/mobile/MobileOtherScan.vue')
createApp({render:()=>h(Other,{side:'pick'})}).use(pinia).use(ElementPlus).use(i18n).mount('#app')
`
const sample = ['PC0000','LOT2'].map((批号,i)=>({
  存货编码:'M-12', 存货名称:'测试物料', 计量单位:'kg', 现存量:5+i, 批号, 仓库:'模拟仓库', 仓库编码:'A',
}))
const fixture = {
  name:'manual-code-check', enforce:'pre',
  resolveId(id){if(id==='virtual:manual-code') return root+'/src/manual-code-fixture.js'},
  load(id){if(id===root+'/src/manual-code-fixture.js') return ui},
  configureServer(server){
    server.middlewares.use(async(req,res,next)=>{
      const path=req.url.split('?')[0]
      if(path==='/manual'){
        res.setHeader('Content-Type','text/html; charset=utf-8')
        return res.end('<meta charset="utf-8"><title>手输物料编码测试</title><div style="font:15px sans-serif;background:#fff3c4;padding:10px">本地模拟库存 · 不连接账套</div><div id="app"></div><script type="module" src="/@id/virtual:manual-code"></script>')
      }
      if(!path.startsWith('/api/')) return next()
      const chunks=[]
      for await (const chunk of req) chunks.push(chunk)
      const reply=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({code:200,data}))}
      if(path.endsWith('/queryFormDataList')){
        const {panelCode,condition}=JSON.parse(Buffer.concat(chunks).toString())
        const list=panelCode==='STOCK_PICK'?sample.filter(row=>row.存货编码===condition?._itemCode):[]
        if(panelCode==='STOCK_PICK') console.log('STOCK_PICK',condition?._itemCode,list.length)
        return reply({list,totalSize:list.length})
      }
      return reply({list:[]})
    })
  }
}
const app=await createServer({root,plugins:[fixture],server:{host:'127.0.0.1',port:54239,strictPort:true,open:false,hmr:false}})
await app.listen()
console.log('http://127.0.0.1:54239/manual')
setTimeout(()=>app.close(), 15*60*1000)
