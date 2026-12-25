const task = await useTaskSpace('pick-main-material-20261104-rd-edit-1223')
const page = task.page('p1')
const base='http://127.0.0.1:15173/'
const other=task.page("p2")
const pages=[page,other]
const test=async p=>{if(!await p.evaluate(()=>JSON.parse(localStorage.mes_user||'{}').factory==='YJ_TEST'&&location.origin==='http://127.0.0.1:15173'))throw Error('local test only')}
const inspect=async p=>{await test(p);console.log((await p.snapshot()).split('\n').filter(s=>/未保存|存为草稿|正在编辑|未找到|正在确认|暂时无法|保存成功/.test(s)).slice(-10));console.log(await p.evaluate(()=>[location.hash,document.querySelector('.approval-side')?.innerText.slice(0,188),[...document.querySelectorAll('.approval-layout textarea:not([disabled]):not([readonly]),.approval-layout input:not([disabled]):not([readonly])')].slice(0,5).map(e=>[e.className,e.placeholder,e.value.length])]))}
for(const p of pages){await test(p);console.log(await p.evaluate(()=>[...document.querySelectorAll('.approval-layout input:not([readonly]),.approval-layout textarea:not([readonly])')].filter(x=>x.offsetWidth).slice(0,15).map((x,i)=>[i,x.tagName,x.parentElement.className,x.closest('tr')?.innerText.slice(0,27),x.closest('[data-field]')?.dataset.field])));console.log((await p.snapshot()).split('\n').filter(x=>x.includes('保存为草稿')||x.includes('立项背景')||x.includes('产品编号')).slice(-6))}
