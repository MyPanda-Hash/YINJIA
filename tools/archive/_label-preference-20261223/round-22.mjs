const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
const {probe}=await import('./probe.mjs')
const {check,viewport}=await probe(page,task)
await viewport(390)
for(const lang of ['en','ja','zh-CN']){
  await page.evaluate(async lang=>{
    const {ensureLocalePack,i18n}=await import(performance.getEntriesByType('resource').find(e=>e.name.includes('/src/i18n/index.js')).name)
    await ensureLocalePack(lang)
    i18n.global.locale.value=lang
  },lang)
  await check('frame-'+lang,'75x100','.frame-page .label-paper')
}
