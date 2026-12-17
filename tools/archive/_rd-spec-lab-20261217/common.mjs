import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export async function login(page) {
  if (!await page.evaluate(() => ['http://localhost:5173','http://127.0.0.1:18147'].includes(location.origin) &&
    location.hash.startsWith('#/login') && document.querySelector('form')?.innerText.includes('YINJIA-MES·测试库'))) {
    throw Error('仅允许在本机测试工厂登录')
  }
  // 按仓库的本机操作说明取值，不在归档脚本中复制凭据。
  const doc = await readFile('D:/workspace/yinjia/.dsh/skills/ego-browser-default/SKILL.md', 'utf8')
  const [,account,secret] = doc.match(/账号 `([^`]+)` \/ `([^`]+)`/)
  await page.fill('input[placeholder="请输入登录账号"]', account)
  await page.fill('input[placeholder="请输入登录密码"]', secret)
  await page.click('loc=role:button[name="进入系统"]')
  await page.waitForFunction(()=>!location.hash.startsWith('#/login') && document.body.innerText.includes('测试库'),undefined,{timeout:13000})
}

export async function shot(task,page,name,selector,height=850) {
  const w=await page.cdp('Browser.getWindowForTarget',{})
  if(w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
  const clip=await page.evaluate(([s,h])=>{
    const el=[...document.querySelectorAll(s)].find(e=>e.offsetWidth)
    if(!el) throw Error(s)
    const {x,y,width,height}=el.getBoundingClientRect()
    return {x:Math.max(0,x),y:Math.max(0,y),width:Math.min(innerWidth-x,width),height:Math.min(innerHeight-y,height,h)}
  },[selector,height])
  const {zoom=1}=(await page.cdp('Page.getLayoutMetrics')).cssVisualViewport
  for(const k of Object.keys(clip))clip[k]=Math.round(clip[k]*zoom)
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url)),clip})
}
