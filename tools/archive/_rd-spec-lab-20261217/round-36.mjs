const task = await useTaskSpace('pick-main-material-20261104-rd-20261217-1410')
const page = task.page('p1')
import { shot } from './common.mjs'
const settled = ()=>page.evaluate(async()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))))
if(!await page.evaluate(()=>document.body.innerText.includes('YINJIA-MES·测试库')))throw Error('只查测试账套')
for(const [panel,period] of [['RD_SPIKE_WATER','all'],['RD_DOM_TEST','lastMonth']]){
  await page.goto('http://localhost:5173/#/panelx/list/'+panel)
  await page.waitForSelector('.as-side-btns button')
  console.log((await page.snapshot()).split('\n').filter(l=>l.includes('汇总表')).slice(-3))
  await page.click('loc=role:button[name="汇总表"]')
  await page.waitForFunction(()=>document.querySelector('.tas-page .tas-datatime em')?.innerText.length>3)
  await page.click('.tas-controls input[value="'+period+'"] + span')
  await page.waitForFunction(n=>document.querySelector('.tas-stats')?.innerText.includes(n),period==='all'?'1500':'3')
  for(const [from,label,loc] of [['中','English (en)','en'],['EN','日本語 (ja)','ja'],['JA','简体中文','zh-CN']]){
    await page.click('text="'+from+'"')
    await page.waitForSelector('loc=role:menuitem[name="'+label+'"]')
    await page.click('loc=role:menuitem[name="'+label+'"]')
    await page.waitForFunction(l=>document.documentElement.lang===l,loc)
    await settled()
    const info=await page.evaluate(()=>[document.querySelector('.tas-page .tas-title').innerText,document.querySelector('.tas-stats').innerText.slice(0,125),[...document.querySelectorAll('.tas-page th,.tas-page .el-input__inner,.tas-controls span,.tas-stat,.tas-page .el-tabs__item')].map(e=>e.placeholder||e.innerText).filter(s=>/[\u4e00-\u9fa5]/.test(s))])
    console.log(loc,info[0],info[1],loc==='en'?info[2]:info[2].length)
    await shot(task,page,panel+'-'+loc,'.tas-page',period==='all'?370:410)
  }
}
