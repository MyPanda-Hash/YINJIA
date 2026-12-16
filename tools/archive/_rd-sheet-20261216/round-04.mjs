const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
console.log(await page.evaluate(async()=>{
  const req=(await import('/src/core/request.js')).default
  const data=await req.get('/rd/product/assemblyBom',{params:{code:'S022-3'}})
  const f=await req.get('/px/getPanelConfig',{params:{panelCode:'RD_APPROVAL'}})
  return {keys:Object.keys(f.data.dataSchema).slice(0,8), sample:JSON.stringify(f.data.dataSchema).slice(0,330), bom:data.data.明细.map(x=>[x.单据编号,x.子件编码,x.标准用量]),components:performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/\/DocSheet.vue|\/RecordSheetPanels.vue|\/docSheetConfigs.js/.test(n)).slice(0,8)}
}))
