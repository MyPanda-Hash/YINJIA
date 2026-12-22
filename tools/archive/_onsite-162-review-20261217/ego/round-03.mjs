import {task,p,site,shot,gate,view,probe} from './common.mjs'
console.log(await p.evaluate(async()=>{
const data=await (await fetch('/api/auth/userinfo',{headers:{Authorization:'Bearer '+localStorage.getItem('mes_token')}})).json()
return [location.origin,JSON.parse(localStorage.getItem('mes_user')||'{}')?.factory,JSON.parse(localStorage.getItem('mes_factory')||'{}')?.code,document.querySelector('script[type=module]')?.src,[...document.querySelectorAll('button')].filter(e=>e.innerText.includes('YINJIA')).map(x=>x.innerText.slice(0,18)),data.code,data.data?.factory?.code||data.data?.factory,Object.keys(data.data||{}).slice(0,8)]
}))
