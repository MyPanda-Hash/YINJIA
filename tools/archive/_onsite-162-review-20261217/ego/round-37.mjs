import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.goto(site+'/#/dashboard')
await p.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText==='我的桌面')
console.log('恢复',await p.evaluate(()=>[location.hash,document.querySelector('.tabsbar .tab.active')?.innerText]))
const loader=await p.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
 if(location.origin==='http://36.140.66.163:8090'&&JSON.parse(localStorage.getItem('mes_factory')||'{}').code==='YJ_TEST'){
  window.YjNative={getBaseUrl:()=>location.origin}
  const read=Storage.prototype.getItem
  Storage.prototype.getItem=function(k){return k==='mes_mobile_mode'?'0':read.call(this,k)}
 }`})
try{
 await p.reload()
 await p.waitForFunction(()=>location.hash==='#/m'&&document.body.innerText.includes('自制料制程拍照'),undefined,{timeout:6500})
 console.log('模拟安卓旧偏好',await p.evaluate(()=>[location.hash,!!window.YjNative,localStorage.getItem('mes_mobile_mode'),document.body.innerText.includes('自制料制程拍照')]))
 console.log((await p.snapshot({scope:'full_page'})).split('\n').filter(x=>x.includes('制程拍照')).slice(0,3))
 console.log(await p.evaluate(()=>[...document.querySelectorAll('*')].filter(n=>!n.childElementCount&&n.innerText==='自制料制程拍照').slice(0,1).map(e=>e.parentElement.outerHTML.slice(0,124))))
 await p.evaluate(()=>[...document.querySelectorAll('*')].find(n=>!n.childElementCount&&n.innerText==='自制料制程拍照')?.parentElement?.setAttribute('data-proof','photo'))
 if(await p.evaluate(()=>!!document.querySelector('[data-proof="photo"]'))){
  await p.evaluate(()=>document.querySelector('[data-proof="photo"]').scrollIntoView({block:'center',behavior:'instant'}))
  await shot('mobile-entry','[data-proof="photo"]',104,330)
 }
}finally{
 await p.cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:loader.identifier})
 await p.goto(site+'/?check162=desktop#/dashboard')
 await p.waitForFunction(()=>!window.YjNative&&location.hash==='#/dashboard'&&document.querySelector('.tabsbar .tab.active')?.innerText==='我的桌面')
 await gate()
 console.log('恢复桌面成功')
}
