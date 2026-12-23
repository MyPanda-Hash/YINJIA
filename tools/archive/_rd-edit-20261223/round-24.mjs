const task = await useTaskSpace('pick-main-material-20261104-rd-edit-1223')
const page = task.page('p1')
const base='http://127.0.0.1:15173/'
const other=task.page("p2")
const pages=[page,other]
const test=async p=>{if(!await p.evaluate(()=>JSON.parse(localStorage.mes_user||'{}').factory==='YJ_TEST'&&location.origin==='http://127.0.0.1:15173'))throw Error('local test only')}
const inspect=async p=>{await test(p);console.log((await p.snapshot()).split('\n').filter(s=>/未保存|存为草稿|正在编辑|未找到|正在确认|暂时无法|保存成功/.test(s)).slice(-10));console.log(await p.evaluate(()=>[location.hash,document.querySelector('.approval-side')?.innerText.slice(0,188),[...document.querySelectorAll('.approval-layout textarea:not([disabled]):not([readonly]),.approval-layout input:not([disabled]):not([readonly])')].slice(0,5).map(e=>[e.className,e.placeholder,e.value.length])]))}
const docs=[['RD_PROD_INFO','PI-2026-12-0010'],['RD_APPROVAL','LXA-2026-12-0002']]
const link=([code,no])=>base+'#/panelx/list/'+code+'?docNo='+no
const snap=async(p,file)=>{const {windowId}=await p.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await p.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-edit-20261223-1310/'+file+'.png'})}
await page.click('text="EN"')
await page.waitForFunction(()=>document.body.innerText.includes('日本語 (ja)'))
await page.click('text="日本語 (ja)"')
await page.waitForFunction(()=>localStorage.mes_locale==='ja')
await other.goto(base+'?ja=1#/panelx/list/'+docs[1][0]+'?docNo='+docs[1][1])
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('JA"')||l.includes('日"')).slice(0,4))
