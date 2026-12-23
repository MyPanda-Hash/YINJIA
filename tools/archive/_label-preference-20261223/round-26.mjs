const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
// 仅还原第 02 轮确认原本不存在且内容与本轮点选一致的测试偏好。
console.log(await page.evaluate(async()=>{
 const {user}=(await import('/src/core/panel-runtime.js')).useAppContext()
 const key='yj.print.labelPaper.'+user.account
 const value=localStorage.getItem(key)
 if(user.userInfo.factory==='YJ_TEST' && value==='["75x100","100x75","A4","70x50"]'){
   localStorage.removeItem(key)
   return 'restored'
 }
 return {factory:user.userInfo.factory,value}
}))
