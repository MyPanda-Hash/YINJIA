// 只读模拟。以本机工作区的 Vue 源码执行，所有接口均为内存模拟。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'

const frontend = new URL('../../../frontend/', import.meta.url)
const require = createRequire(new URL('package.json', frontend))
const Vue = require('vue')
const { h, ref, watch, nextTick, onUnmounted, getCurrentInstance, createRenderer } = Vue
const { useDialog, ZINDEX_INJECTION_KEY, ID_INJECTION_KEY } = require('element-plus')
const { parse, compileScript, babelParse } = require('@vue/compiler-sfc')
const { compile } = require('@vue/compiler-dom')
const read = name => readFileSync(new URL('src/core/views/' + name + '.vue', frontend), 'utf8')
const parseModule = text => babelParse(text, {sourceType: 'module'}).program.body
const descriptor = (text, name) => {
  const {descriptor,errors} = parse(text, {filename:name+'.vue'})
  assert.deepEqual(errors,[])
  console.log('Vue source', name, createHash('sha256').update(text).digest('hex').slice(0,16))
  return descriptor
}
const display = name => props => h(name, props)
const dependencies = {
  ...Vue,
  tt: text => text,
  ElMessage: {info(){},success(){},warning:text=>warnings.push(text),error:text=>{throw Error(text)}},
  usePanelRuntime:()=>api,
  request:{get:async url=>{
    assert.equal(url,'/px/puPrint/deliverySources')
    return {code:200,data:{rows:[structuredClone(delivery)],total:1}}
  }},
  DeliverySourcePickDialog: display('unopened-pick-dialog'),
  OccupiedDocsDialog: display('unopened-occupied-dialog'),
}
for (const mod of ['selection/genWhBin','selection/pushGenerateLines','selection/pickRowStyle','selection/orderPending','panel-engine']) {
  Object.assign(dependencies,await import(new URL('src/core/'+mod+'.js',frontend)))
}
const live = new Map()
function loadComponent(name, source=read(name)) {
  const d = descriptor(source,name)
  const compiled = compileScript(d,{id:'probe-'+name})
  const ast = parseModule(compiled.content)
  let js = ''
  for (const node of ast) {
    if(node.type==='ImportDeclaration') {
      for(const s of node.specifiers) assert.ok(s.local.name in dependencies,'未提供组件依赖 '+s.local.name)
      continue
    }
    if(node.type==='ExportDefaultDeclaration') js += 'return '+compiled.content.slice(node.declaration.start,node.declaration.end)
    else js+=compiled.content.slice(node.start,node.end)+'\n'
  }
  const comp = Function(...Object.keys(dependencies),js)(...Object.values(dependencies))
  const {code}=compile(d.template.content,{mode:'function',prefixIdentifiers:true,bindingMetadata:compiled.bindings})
  comp.render=Function('Vue',code)(Vue)
  const original=comp.setup
  comp.setup=(props,ctx)=>{
    const current=getCurrentInstance()
    const set=live.get(name)??new Set()
    live.set(name,set)
    set.add(current)
    onUnmounted(()=>set.delete(current))
    return original(props,ctx)
  }
  comp.name=name
  dependencies[name]=comp
  return comp
}
const panel=descriptor(read('PanelxList'),'PanelxList')
const tags=['GenerateLinesDialog','MergePickDocsDialog'].map(name=>{
  const tag = panel.template.ast.children.find(n=>n.tag==='div').children.find(n=>n.tag===name)
  assert.ok(tag,'目标组件不再挂在 PanelxList 根节点下，请复查挂载条件')
  return tag.loc.source
})
const selected=new Set(['onMergeDocsPicked','openGenerateDialog','mergePickAction','mergePickVisible','genVisible','genAction','genDocNos','genMerge'])
const methods=parseModule(panel.scriptSetup.content)
  .filter(node=>selected.has(node.id?.name || node.declarations?.[0]?.id.name))
  .map(node=>panel.scriptSetup.content.slice(node.start,node.end))
assert.equal(methods.length,selected.size)
console.log('真实父组件挂载片段',tags.map(t=>t.replace(/\s+/g,' ')))
loadComponent('DeliverySourceTable')
loadComponent('MergePickDocsDialog')
loadComponent('GenerateLinesDialog')
const root=loadComponent('PanelSubset','<template><div>'+tags.join('\n')+'</div></template>\n<script setup>\n'
  +'const panelCode="PU_ORDER",pushTargets={"生成送料暂收单":"QC_RECV"}\nconst onGenerateDone=()=>{}\n'
  +methods.join('\n')+'\n</script>')

// Vue 自定义渲染器仅保留组件树、事件和作用域。真实 Element Plus useDialog 负责 @open 和销毁标志。
// Node 无浏览器动画，modelValue 变为 false 时直接结束离场动画。表格和输入控件不做 DOM 排版。
const host=(type,text='')=>({type,text,children:[],attrs:{},style:{}})
const detach=el=>{if(el.parent){let i=el.parent.children.indexOf(el);if(i>=0)el.parent.children.splice(i,1)}el.parent=null}
const renderer=createRenderer({
  createElement:tag=>host(tag),createText:t=>host('text',t),createComment:t=>host('comment',t),
  insert(el,parent,anchor){detach(el);const i=anchor?parent.children.indexOf(anchor):-1
    parent.children.splice(i<0?parent.children.length:i,0,el);el.parent=parent},
  remove:detach,setElementText:(el,t)=>{el.text=t},setText:(el,t)=>{el.text=t},
  patchProp:(el,k,old,v)=>{el.attrs[k]=v},parentNode:el=>el.parent,
  nextSibling:el=>el.parent?.children[el.parent.children.indexOf(el)+1]||null,
})
const Dialog={
  inheritAttrs:false,props:{modelValue:Boolean,destroyOnClose:Boolean},
  emits:['open','close','closed','update:modelValue'],
  setup(props,{slots,attrs}){
    const d=useDialog(props,ref())
    watch(()=>props.modelValue,v=>{if(!v){d.beforeLeave();d.afterLeave()}})
    return ()=>h('dialog',{class:attrs.class},d.rendered.value?[slots.default?.(),slots.footer?.()]:[])
  }
}
const env=host('root')
const descendants=el=>[el,...el.children.flatMap(descendants)]
const button=(cls,title)=>{
  const dialog=descendants(env).find(el=>el.type==='dialog'&&el.attrs.class===cls&&el.children.length)
  assert.ok(dialog,'找不到对话框 '+cls)
  const btn=descendants(dialog).find(el=>el.type==='button'&&descendants(el).map(n=>n.text).join('').trim()===title)
  assert.ok(btn,'找不到按钮 '+title)
  assert.ok(!btn.attrs.disabled, title+' 被禁止')
  return btn.attrs.onClick()
}
const settle=async()=>{await nextTick();await new Promise(resolve=>setImmediate(resolve));await nextTick()}
const instances=name=>[...live.get(name)]
const state=name=>instances(name)[0].setupState
const gen=()=>state('GenerateLinesDialog')
const parent=()=>state('PanelSubset')
const warnings=[],sent=[],calls=[]
const row=(no,id=1)=>({lineKey:no+'#'+id,id,rowKind:'order',订单数量:100,数量:100,剩余数量:100,已打印数量:0,可送上限:100,批次号:'PRESET-'+no,物料编码:'ITEM'})
// PushGenerateHandler 按订单行切出已打印量，原订单行即使剩余 0 也保留。
const withLabel=(no,free=100,printed=12)=>[
  {...row(no),订单数量:free+printed,已打印数量:printed,数量:free,剩余数量:free,可送上限:free},
  {...row(no),lineKey:no+'#1@21',rowKind:'printed',订单数量:free+printed,已打印数量:printed,数量:printed,剩余数量:printed,可送上限:printed,批次号:'DELIVERY-'+no}
]
const line=(no='PO1',qty=12,gift=2)=>({采购订单号:no,lineId:1,送货数量:qty,赠品数量:gift,批次号:'DELIVERY-'+no})
let delivery={docNo:'MP-A',lines:[line()]}
let variants={PO1:withLabel('PO1')}
const submit=async payload=>{sent.push(JSON.parse(JSON.stringify(payload)));return {}}
const api={
  queryFormDataList:async()=>({list:[]}),purchaseFlowSources:async()=>({list:[]}),
  pushFlowLines:async ({sourceNos})=>{
    calls.push(sourceNos.join(','))
    return {batchFlow:true,targetPanel:'QC_RECV',docs:sourceNos.map(no=>({
      sourceNo:no,batchFlow:true,header:{供应商:'样例供应商'},status:'已审核',
      lines:structuredClone(variants[no]??[row(no)]),
    }))}
  },
  pushFlowMerge:submit,pushFlowGenerate:submit,errMsg:err=>err.message,
}
const app=renderer.createApp(root)
app.provide(ZINDEX_INJECTION_KEY,{current:0})
app.provide(ID_INJECTION_KEY,{prefix:162,current:0})
for (const name of ['GenerateLinesDialog','MergePickDocsDialog']) app.component(name,dependencies[name])
app.component('ElDialog',Dialog)
app.component('ElButton',{inheritAttrs:false,setup(props,{slots,attrs}){return()=>h('button',attrs,slots.default?.())}})
for(const tag of ['ElInput','ElCheckbox','ElTable','ElTableColumn','ElRadioGroup','ElRadioButton','ElPagination','ElInputNumber','ElDatePicker','ElTag','ElEmpty','ElSelect','ElOption']) app.component(tag,{inheritAttrs:false,render:()=>h('control')})
app.directive('loading',{})
app.mount(env)
await settle()
const action='生成送料暂收单'
const open=async(nos,merge=false)=>{parent().openGenerateDialog(action,nos,merge);await settle();assert.equal(gen().docs.length,nos.length)}
const cancel=async()=>{await button('gl-dialog','取消');await settle();assert.equal(parent().genVisible,false)}
const closeIfOpen=async()=>{await settle();if(parent().genVisible)await cancel()}
const pick=async inner=>{
  if(inner) await button('gl-dialog','选择单据')
  else {parent().mergePickAction=action;parent().mergePickVisible=true}
  await settle()
  const picker=instances('MergePickDocsDialog').find(c=>c.props.modelValue)
  assert.ok(picker)
  picker.setupState.srcTab='delivery'
  await settle()
  const table=state('DeliverySourceTable')
  table.pickRow(table.flatRows[0])
  assert.deepEqual(JSON.parse(JSON.stringify(table.take().lines)),delivery.lines)
  await button('mpd-dialog','加入合单')
  await settle()
  console.log('选择后原选单窗仍打开',picker.props.modelValue)
  if(picker.props.modelValue){picker.setupState.close();await settle()}
}
const report=(test,extra={})=>console.log(JSON.stringify({test,uid:instances('GenerateLinesDialog')[0].uid,
  data:gen().docs.map(d=>({no:d.sourceNo,batch:gen().batchNoOf[d.sourceNo],rows:d.lines.map(r=>({key:r.lineKey,qty:gen().qtyOf[r.lineKey],gift:gen().giftOf[r.lineKey]??0,selected:gen().pickedByDoc[d.sourceNo]?.includes(r.lineKey)}))})),
  calls:calls.splice(0),warnings:warnings.splice(0),sent:sent.splice(0),...extra}))
const initial=instances('GenerateLinesDialog')[0]
await pick(false)
await button('gl-dialog','确定合单生单')
await settle()
report('1. 首次合单选单→送货单，仅一张来源订单',{source:delivery})
await cancel()
console.log('取消后',JSON.stringify({sameGenerateInstance:initial===instances('GenerateLinesDialog')[0],unmounted:initial.isUnmounted,innerContentDisposed:instances('MergePickDocsDialog').length===1}))
variants={}
await open(['PO1','PO2'],true)
gen().giftOf['PO1#1']=3
await cancel()
await open(['PO3'])
await button('gl-dialog','确定生单')
report('2. 换另一张订单 PO3，行 ID 同为 1')
await cancel()
variants={PO1:[row('PO1',2)]}
await open(['PO1'])
await button('gl-dialog','确定生单')
report('3. 同一单号，行 ID 改为 2')
await cancel()
variants={}
await open(['PO1','PO2'],true)
await button('gl-dialog','确定合单生单')
report('4. 回到原单号和行 ID，未重填赠品')
await closeIfOpen()
await open(['PO1','PO2'],true)
gen().giftOf['PO1#1']=0
gen().batchNoOf.PO1='MANUAL-A';gen().batchNoOf.PO2='MANUAL-B'
gen().qtyOf['PO1#1']=11;gen().qtyOf['PO2#1']=15
await button('gl-dialog','确定合单生单')
report('5. 两张订单手填批次和数量')
await closeIfOpen()
await open(['PO2','PO3'],true)
variants={PO4:withLabel('PO4')}
delivery={docNo:'MP-B',lines:[line('PO4')]}
await pick(true)
report('6. 合单页内二次选择送货单，添加新订单未打印行',{source:delivery})
delivery={docNo:'MP-C',lines:[{...line('PO4',19,0),批次号:'',未打料码:1}]}
await pick(true)
report('7. 同一行再次带入零赠品',{source:delivery})
variants={PO5:withLabel('PO5',0)}
delivery={docNo:'MP-D',lines:[line('PO5')]}
await pick(true)
report('8. 二次选择已全部打印的订单，未打印量为零',{source:delivery})
delivery={docNo:'MP-E',lines:[{...line('PO6'),批次号:'',未打料码:1}]}
await pick(true)
report('9. 二次选择未打码的订单',{source:delivery})
await cancel()
console.log('快捷弹窗触发点',JSON.stringify({emitPickDelivery:/emit\(['"]pickDelivery/.test(read('MergePickDocsDialog')),directSetOpen:/deliveryOpen(?:\.value)?\s*=\s*true/.test(read('MergePickDocsDialog'))}))
app.unmount()
console.log('卸载整个面板后',JSON.stringify({unmounted:initial.isUnmounted,live:instances('GenerateLinesDialog').length}))
