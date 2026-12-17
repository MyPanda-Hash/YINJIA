import { writeFile } from 'node:fs/promises'
export const task=await useTaskSpace('review-162-20261217-0925')
export const p=task.page('p1')
export const site='http://36.140.66.163:8090'
export async function gate(){
  const ok=await p.evaluate(site=>location.origin===site&&JSON.parse(localStorage.getItem('mes_user')||'{}').factory==='YJ_TEST'
   && JSON.parse(localStorage.getItem('mes_factory')||'{}').code==='YJ_TEST'
   && document.body.innerText.includes('YINJIA-MES·测试库')
   && document.querySelector('script[type=module]')?.src.endsWith('/assets/index-D8x_zdiM.js'),site)
  if(!ok)throw Error('现场版本、标签或测试工厂不符，停止')
}
export async function view(path,sel){
  await gate()
  await p.goto(site+'/#/'+path,{timeout:24000})
  await p.waitForSelector(sel,{timeout:10500})
  await p.waitForSelector('.el-loading-mask',{state:'hidden',timeout:8000}).catch(()=>{})
  await gate()
  return p.snapshot()
}
export async function probe(codes){
 await gate()
 return p.evaluate(async codes=>{
   const headers={Authorization:'Bearer '+localStorage.getItem('mes_token'),'Content-Type':'application/json'}
   const me=await (await fetch('/api/auth/userinfo',{headers})).json()
   if(me.data?.factory!=='YJ_TEST')throw Error('请确认测试账套 '+me.code)
   const out=[]
   for(const panelCode of codes){
      const r=await fetch('/api/px/queryFormDataList',{method:'POST',headers,body:JSON.stringify({panelCode,pageNo:1,pageSize:50,condition:{},keyword:''})})
      const {code,data}=await r.json()
      out.push([panelCode,code,data?.totalSize,data?.list?.length,Object.keys(data?.list?.[0]||{}).filter(k=>k.includes('状态')||k.includes('审核'))])
   }
   return out
 },codes)
}
export async function shot(name,sel,mh=550,mw=1300){
 const {windowId}=await p.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 const clip=await p.evaluate(sel=>{
   const node=[...document.querySelectorAll(sel)].find(el=>el.offsetWidth&&el.getBoundingClientRect().top<innerHeight)
   if(!node)return null
   const r=node.getBoundingClientRect(), x=Math.max(0,r.x),y=Math.max(0,r.y)
   return {x,y,width:Math.min(innerWidth,r.right)-x,height:Math.min(innerHeight,r.bottom)-y,scale:1}
 },sel)
 if(!clip||clip.width<25||clip.height<8)throw Error('截图目标不可见 '+sel)
 const {zoom=1}=(await p.cdp('Page.getLayoutMetrics')).cssVisualViewport
 clip.height=Math.min(mh,clip.height)
 clip.width=Math.min(mw,clip.width)
 for(const k of ['x','y','width','height'])clip[k]*=zoom
 const {data}=await p.cdp('Page.captureScreenshot',{format:'png',clip})
 await writeFile(new URL(name+'.png',import.meta.url),Buffer.from(data,'base64'))
}
