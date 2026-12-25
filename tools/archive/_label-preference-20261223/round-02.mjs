const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>/打印材料|历史送货单|供应商采购打印|打印单据|二维码标签/.test(l)).slice(-10))
console.log(await page.evaluate(async () => {
 const {user}= (await import('/src/core/panel-runtime.js')).useAppContext()
 const key='yj.print.labelPaper.'+user.account
 const prev=localStorage.getItem(key)
 window.originalPref={key,prev}
 return {isLogin:!!user.account,existing:prev!==null}
}))
