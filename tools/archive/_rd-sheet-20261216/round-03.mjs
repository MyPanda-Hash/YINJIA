const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
console.log(await page.evaluate(async()=>{
  if(!document.body.innerText.includes('测试库')) throw Error('仅测试账套')
  const req=(await import('/src/core/request.js')).default
  const data=await req.get('/rd/product/assemblyBom',{params:{code:'S022-3'}}).catch(e=>({code:e.response?.status}))
  const f=await req.get('/px/getPanelConfig',{params:{panelCode:'RD_APPROVAL'}})
  const p=await req.get('/px/getPanelConfig',{params:{panelCode:'RD_PROD_INFO'}})
  return {code:data?.code,count:data?.data?.明细?.length, fkeys:Object.keys(f.data), pkeys:Object.keys(p.data), pHeader:Object.keys(p.data.header||{}).slice(0,8), fHeader:Object.keys(f.data.header||{}).slice(0,8), title:document.title, vue:!!document.querySelector('#app')?.__vue_app__ }
}))
