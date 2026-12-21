import { page, snap, readState, snapshot, assert } from './common.mjs'
// 请求 100 个包装袋，已提交 50 个，其中已审核 30 个、待审核 20 个。仓库待发应为 50。
async function check(scope,name) {
  await page.waitForSelector(scope+' .mp-q-row')
  for (const [locale,approved,pending] of [['zh-CN','已审核发料','待审核'],['en','Approved issue','Pending review'],['ja','承認済み払出','承認待ち']]) {
    await page.evaluate(async locale=>{await probe.language(locale)},locale)
    const values=await page.evaluate(selector=>Object.fromEntries(
      [...document.querySelectorAll(selector+' .mp-q-row')].map(el=>[
        el.querySelector('.mp-q-lab').innerText,
        el.querySelector('b.num').innerText
      ])
    ),scope)
    const header=await page.evaluate(mode=>{
      const row=mode==='issue' ? document.querySelector('.mp-card .mp-kv .mp-times')?.previousElementSibling : [...document.querySelectorAll('.mp-dv-head .mp-kv')].find(el=>el.querySelector('b')?.textContent.includes('/'))
      return row?.innerText.replace(/\s+/g,' ').trim()
    },name)
    console.log(name,locale,header,values)
    assert.ok(header.includes({'zh-CN':'发齐项数',en:'Items issued in full',ja:'払出完了品目数'}[locale]))
    assert.match(header,/0\s*\/\s*1$/)
    assert.equal(values[approved],'30')
    assert.equal(values[pending],'20')
    if(locale==='zh-CN' && name==='issue') assert.equal(values['待发'],'50')
    await snap('14-'+name+'-'+locale)
  }
  await page.evaluate(async()=>{await probe.language('zh-CN')})
}
await page.evaluate(async()=>{
  const {default:req}=await import('/src/core/request.js')
  const fixture=req.defaults.adapter
  req.defaults.adapter=async config=>{
    const res=await fixture(config)
    if(config.url==='/px/mobilePick/doc') Object.assign(res.data.data,{
      工单:{规格型号:'20 in',计量单位:'件',生产线:'LINE-2'},
      领料部门名称:'组装车间',已领项数:1,物料项数:1,领满项数:0,
      轮次:[
        {轮次:1,领料单号:'PI-SAMPLE-01',数量合计:30,已审批:true},
        {轮次:2,领料单号:'PI-SAMPLE-02',数量合计:20,已审批:false},
      ]
    })
    return res
  }
  await probe.language('zh-CN')
  probe.approvals()
  await probe.screen('list')
})
await page.waitForSelector('.mp-doc')
await page.snapshot({scope:'full_page'})
await page.evaluate(()=>document.querySelector('.mp-doc').click())
await check('.mp','issue')
assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.mp-round')].map(r=>r.lastElementChild.textContent)),['已审核','待审核'])
await page.evaluate(async()=>{await probe.screen('create')})
await page.waitForSelector('.pr-state')
await page.snapshot({scope:'full_page'})
await page.evaluate(()=>[...document.querySelectorAll('.mp-grp-head')].find(r=>r.innerText.includes('已开单')).click())
await page.waitForSelector('.mp-wo-doc')
await page.snapshot({scope:'full_page'})
await page.evaluate(()=>document.querySelector('.mp-wo-doc').click())
await check('.mp-dv-line','request')
await snapshot()
