const task = await useTaskSpace('mix-forming-20261218-1237')
const page = task.page('p1')
async function preview(code,qty,expected,name) {
const selected=await page.evaluate(c=>[...document.querySelectorAll('label[aria-label="选择当前行"]')].find(el=>el.getBoundingClientRect().height && el.closest('tr')?.innerText.includes(c))?.htmlFor,code)
if(!selected) throw Error('没有匹配到工单行')
if(!await page.evaluate(id=>document.getElementById(id)?.checked,selected)) await page.click('label[for="'+selected+'"]')
await page.click('loc=role:button[name="排产"]')
await page.waitForFunction(c=>[...document.querySelectorAll('.el-dialog tr')].some(t=>t.innerText.includes(c)),code,{timeout:8000})
await page.dblclick('css=.el-dialog tr:has-text("'+code+'")')
const dialog='.el-dialog:has(.prp-demand)'
const input=dialog+' input[role=spinbutton]'
await page.waitForFunction(s=>document.querySelector(s)?.value>0,input,{timeout:7000})
await page.fill(input,qty)
await page.press(input,'Tab')
await page.waitForFunction(([s,v])=>document.querySelector(s+' tr.el-table__row')?.cells[5]?.innerText===v,[dialog,expected],{timeout:4000})
const data=await page.evaluate(s=>{const d=document.querySelector(s); return [d.querySelector('input[role=spinbutton]').value,...[...d.querySelectorAll('tr.el-table__row')].map(r=>[r.cells[1].innerText,r.cells[4].innerText,r.cells[5].innerText])]},dialog)
console.log(data)
if(data[0]!==qty||data[1][2]!==expected||data[2][2]!==qty) throw Error('成型与切炭数量错误')

console.log(await page.evaluate(()=>document.documentElement.lang))
await page.keyboard.press('Alt+l')
await page.waitForFunction(()=>document.documentElement.lang!=='zh-CN',undefined,{timeout:2500}).catch(()=>{})
console.log(await page.evaluate(s=>[document.documentElement.lang,document.querySelector(s)?.innerText.slice(-780)],dialog))
}
await preview('B-35-08','498','166','lang')
console.log((await page.snapshot()).split('\n').filter(l=>/language|Language|English|日本語|切换语言/.test(l)).slice(-5))
