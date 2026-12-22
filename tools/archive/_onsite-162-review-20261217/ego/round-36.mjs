import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/api/auth/userinfo')&&r.responseEnd>0))
await p.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText.includes('我的桌面'))
await gate()
const state=()=>p.evaluate(()=>[location.hash,document.querySelector('.tabsbar .tab.active')?.innerText,[...document.querySelectorAll('.tabsbar .tab')].map(i=>i.innerText),!!document.querySelector('.as-panel-RD_APPROVAL')])
console.log('正常会话',await state())
try{
 for (const [visible,route] of [[['RD_APPROVAL','PU_ORDER'],'#/panelx/list/PU_ORDER'],[[],'#/no-menu'],[['PU_ORDER'],'#/panelx/list/PU_ORDER']]){
  await p.evaluate(visiblePanels=>{const u=document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('user')
   if(u.factory?.code!=='YJ_TEST') throw Error('非测试会话')
   u.$patch({isAdmin:false,visiblePanels})
  },visible)
  await p.waitForFunction(route=>location.hash===route&&document.querySelector('.tabsbar .tab.active')&&(route==='#/no-menu'?document.querySelector('.no-menu'):document.querySelector('.act-name')),route,{timeout:4000}).catch(()=>{})
  console.log('模拟菜单',visible,await state())
  if(visible.length===2)await shot('buyer','.tabsbar .tab.active')
 }
}finally{
 await p.goto(site+'/#/dashboard')
 await p.reload()
 await p.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText.includes('我的桌面'),undefined,{timeout:6000}).catch(()=>{})
 console.log('已重载',await state())
}
