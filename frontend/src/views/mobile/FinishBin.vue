<template>
  <component :is="allocate ? ElDialog : 'section'" v-bind="allocate ? dialog : {}" @close="emit('close')">
    <div class="fg-bin" v-loading="busy">
      <template v-if="!allocate">
        <header><h2>{{ tt(pick ? '成品扫码出库' : '扫码调拨仓位') }}</h2></header>
        <form @submit.prevent="load">
          <el-input v-model="q" clearable :placeholder="tt('成品箱码或物料编码')" @input="reset" />
          <el-button v-if="native" @click="scan()">{{ tt('扫码') }}</el-button>
          <el-button type="primary" native-type="submit">{{ tt('查询') }}</el-button>
        </form>
      </template>
      <el-alert v-if="notice" :title="notice" :type="problem ? 'error' : 'success'" show-icon :closable="false" />
      <template v-if="data">
        <template v-if="allocate">
          <div class="fg-head"><b>{{ receipt }}</b><span>{{ tt('ERP单号') }} {{ data.明细[0]?.ERP单号 }}</span></div>
          <article v-for="r in data.明细" :key="r.入库行id">
            <div class="fg-head"><b>{{ r.产品编码 }} · {{ r.产品名称 }}</b><span>{{ r.仓库 }} / {{ r.批次号 }}</span></div>
            <p>{{ tt('实收数量') }} {{ r.实收数量 }} · {{ tt('已分数量') }} {{ r.已分数量 }} ·
              <strong>{{ tt('待分数量') }} {{ r.待分数量 }} {{ r.计量单位 }}</strong></p>
            <div v-for="(part,i) in r.parts" :key="part.id" class="fg-part">
              <el-select v-model="part.bin" filterable :placeholder="tt('调入仓位')">
                <el-option v-for="b in bins(r)" :key="b" :label="b" :value="b" />
              </el-select>
              <el-input v-model="part.qty" inputmode="decimal" :placeholder="tt('数量')" />
              <el-button @click="r.parts.splice(i,1)">{{ tt('移除') }}</el-button>
            </div>
            <el-button v-if="r.待分数量>0" text type="primary" @click="addPart(r)">＋ {{ tt('添加仓位') }}</el-button>
          </article>
        </template>
        <template v-else>
          <div class="fg-head">
            <b>{{ data.扫描.产品编码 }} {{ data.明细[0]?.产品名称 }}</b>
            <span v-if="data.扫描.批次号">{{ tt('批次号') }} {{ data.扫描.批次号 }}</span>
          </div>
          <p v-if="data.扫描.箱码">{{ tt('剩余件数') }} {{ data.扫描.剩余件数 }} / {{ data.扫描.装箱数量 }}</p>
          <template v-if="pick">
            <el-select v-model="saleId" filterable clearable :placeholder="tt('选择销售出库单或销售订单')" @change="clearChoice">
              <el-option v-for="s in data.销售" :key="s.销售行id" :value="s.销售行id" :label="saleName(s)" />
            </el-select>
            <p v-if="sale">{{ sale.仓库 }} · {{ tt('应发数量') }} {{ sale.应发数量 }} · {{ tt('已拣数量') }} {{ sale.已拣数量 }}
              · <strong>{{ tt('待拣数量') }} {{ sale.待拣数量 }} {{ sale.计量单位 }}</strong>
              <br v-if="sale.指定批次" /> {{ sale.指定批次 ? tt('指定批次') + ' ' + sale.指定批次 : '' }}</p>
            <p v-if="!data.销售.length">{{ tt('暂无待拣销售行，可查看仓位') }}</p>
          </template>
          <p v-if="!data.明细.length">{{ tt('暂无已分仓记录') }}</p>
          <article v-for="r in data.明细" :key="JSON.stringify([r.仓库编码,r.批次号,r.仓位,r.计量单位])"
            :class="{ match: same(r), selected: r.checked }">
            <div class="fg-head">
              <el-checkbox v-model="r.checked" :disabled="disabled(r)" @change="suggest(r)">
                <b>{{ r.仓位 }}</b> · {{ r.仓库 }}
              </el-checkbox>
              <strong :class="{ shortage: Number(r.现存量) < 0 }">{{ r.现存量 }} {{ r.计量单位 }}</strong>
            </div>
            <span>{{ tt('批次号') }} {{ r.批次号 }} <b v-if="same(r)"> · {{ tt('同批') }}</b></span>
            <div v-if="r.checked" class="fg-part">
              <el-input v-model="r.qty" inputmode="decimal" :placeholder="tt('本次数量')" />
              <template v-if="!pick">
                <el-select v-model="r.bin" filterable :placeholder="tt('调入仓位')">
                  <el-option v-for="b in bins(r)" :key="b" :label="b" :value="b" :disabled="b===r.仓位" />
                </el-select>
                <el-button v-if="native" @click="scan(r)">{{ tt('扫码') }}</el-button>
              </template>
              <b v-else>→ {{ tt('备货仓') }}</b>
            </div>
          </article>
        </template>
        <footer v-if="data.明细.length">
          <span>{{ tt('已选') }} {{ lines.length }} · {{ tt('数量') }} {{ total }}</span>
          <el-button type="primary" :disabled="!lines.length || lines.some(l=>!l.数量 || (!pick && !l.调入仓位)) || busy || !canSubmit" @click="save">{{ tt('确认提交') }}</el-button>
        </footer>
      </template>
    </div>
  </component>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElDialog, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'
import { canDo } from '@core/auth/panelAccess'
import request from '@core/request'
import { unwrapStrict, errMsg } from '@core/panel-engine'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { finishRequestId } from '@/business/finishLabel'

const props = defineProps({ mode: String, receipt: String })
const emit = defineEmits(['close'])
const user = useUserStore()
const native = hasNativeScan()
const allocate = computed(() => props.mode === 'allocate')
const pick = computed(() => props.mode === 'pick')
const canSubmit = computed(() => allocate.value || canDo(user,pick.value?'FINISH_PICK':'FINISH_MOVE','add'))
const dialog = computed(() => ({ modelValue:true, title:tt('仓位分单'), width:'min(760px,96vw)',
  appendToBody:true, closeOnClickModal:false, top:'5vh' }))
const q=ref(''), data=ref(null), saleId=ref(null), busy=ref(false), notice=ref(''), problem=ref(false)
const sale=computed(() => data.value?.销售?.find(s => s.销售行id === saleId.value))
const bins=r => data.value.仓位.filter(b=>b.仓库编码===r.仓库编码).map(b=>b.仓位编码)
const same=r => !!data.value.扫描.批次号 && r.批次号===data.value.扫描.批次号
const saleName=s => s.销售出库单号+' #'+s.出库行号+' · '+(s.销售订单号 || tt('待关联'))+
  (s.订单行号 ? ' #'+s.订单行号 : '')+' · '+s.仓库+' · '+s.待拣数量
function disabled(r) {
  const box=data.value.扫描
  return (box.箱码 && (!same(r) || box.剩余件数<=0)) ||
    (pick.value && (!sale.value || sale.value.仓库编码!==r.仓库编码 || sale.value.计量单位!==r.计量单位 ||
      (!!sale.value.指定批次 && sale.value.指定批次!==r.批次号)))
}
function addPart(r) { r.parts.push({id:finishRequestId(),bin:'',qty:''}) }
function reset() { data.value=null; saleId.value=null; notice.value='' }
function clearChoice() { for (const r of data.value.明细) { r.checked=false; r.qty='' } }
function suggest(r) {
  r.qty=''
  if (!r.checked) return
  const cap=Math.min(sale.value?.待拣数量 ?? Infinity,data.value.扫描.剩余件数 ?? Infinity)
  const qty=Math.min(r.现存量,cap-total.value)
  if (qty>0) r.qty=String(+qty.toFixed(4))
}
const lines=computed(() => (data.value?.明细 || []).flatMap(r=>{
  const base={ 仓库编码:r.仓库编码,批次号:r.批次号,计量单位:r.计量单位 }
  if (allocate.value) return r.parts.map(p=>({...base,入库行id:r.入库行id,调入仓位:p.bin,数量:p.qty}))
  return r.checked ? [{...base,调出仓位:r.仓位,调入仓位:r.bin,数量:r.qty}] : []
}))
const total=computed(()=>+(lines.value.reduce((n,r)=>n+(Number(r.数量)||0),0)).toFixed(4))
let requestId='',previous=''
function fail(e) { problem.value=true; notice.value=tt(errMsg(e)) }
async function scan(row) {
  const result=await scanOnce()
  if (!result.ok) return
  if (row) {
    const value=result.text.trim()
    if (bins(row).includes(value) && value!==row.仓位) row.bin=value
    else { problem.value=true; notice.value=tt('仓位不存在、已停用或不属于当前仓库') }
    return
  }
  q.value=result.text.trim()
  await load()
}
async function load() {
  if (busy.value || (!allocate.value && !q.value.trim())) return
  busy.value=true
  reset()
  try {
    const url='/px/finishBin/'+(allocate.value?'receipt':props.mode)
    const params=allocate.value?{no:props.receipt}:{q:q.value.trim()}
    const res=unwrapStrict(await request.get(url,{params}))
    if (!allocate.value && params.q!==q.value.trim()) return
    data.value=res
    for (const r of res.明细) {
      r.parts=[]
      if (allocate.value && res.明细.length===1 && r.待分数量>0) addPart(r)
    }
    if (pick.value && res.销售.length===1) saleId.value=res.销售[0].销售行id
  } catch(e) { fail(e) } finally { busy.value=false }
}
async function save() {
  if (busy.value || !lines.value.length) return
  problem.value=true
  if (lines.value.some(r=>!(Number(r.数量)>0) || !/^\d+(\.\d{1,4})?$/.test(r.数量) || (!pick.value && !r.调入仓位)))
    return notice.value=tt('请选择仓位并填写数量')
  if (pick.value && (!sale.value || total.value>sale.value.待拣数量))
    return notice.value=tt('超过销售行待拣数量')
  if (!allocate.value && data.value.扫描.箱码 && total.value>data.value.扫描.剩余件数)
    return notice.value=tt('超过该箱剩余件数')
  const body={ 入库单号:props.receipt,扫码:q.value.trim(),销售行id:saleId.value || 0,明细:lines.value }
  const summary=lines.value.map(l=>[l.批次号, l.调出仓位, '→', pick.value?tt('备货仓'):l.调入仓位, l.数量, l.计量单位].join(' ')).join('\n')
  busy.value=true
  try {
    await ElMessageBox.confirm(summary,sale.value?.销售出库单号 || tt('确认提交'),{type:'info'})
    const key=JSON.stringify(body)
    if (previous!==key) { previous=key; requestId=finishRequestId() }
    const send=已确认差额=>request.post('/px/finishBin/'+props.mode,{ ...body,请求号:requestId,已确认差额 })
    let answer=await send()
    while (answer.code===409 && answer.data?.待确认差额?.length) {
      const gaps=answer.data.待确认差额
      await ElMessageBox.confirm([tt('仓库 · 仓位 · 批次 · 超出数量'),...gaps].join('\n'),
        tt('仓位库存不足，请核对差额'),{type:'warning',confirmButtonText:tt('确认负库存并提交'),
          customStyle:{whiteSpace:'pre-line'},closeOnClickModal:false})
      answer=await send(gaps)
    }
    const res=unwrapStrict(answer)
    const remaining=pick.value ? ' · '+tt('待拣数量')+' '+Number((sale.value.待拣数量-total.value).toFixed(4)) : ''
    reset()
    q.value=''
    previous=''
    if (allocate.value) { busy.value=false; await load() }
    problem.value=false
    notice.value=tt('提交成功')+' · '+res.单据编号+remaining
  } catch(e) { if (e!=='cancel' && e!=='close') fail(e) }
  finally { busy.value=false }
}
watch(()=>props.mode,()=>{ q.value=''; reset() })
onMounted(()=>{ if (allocate.value) load() })
</script>

<style scoped>
.fg-bin{max-width:760px;margin:auto;padding:12px 6px;color:var(--el-text-color-primary);overflow-wrap:anywhere}
.fg-bin h2{font-size:19px;margin:0 0 16px}
.fg-bin form,.fg-part,.fg-head,.fg-bin footer{display:flex;gap:8px;align-items:center;margin:10px 0}
.fg-head,.fg-bin footer{justify-content:space-between;flex-wrap:wrap}
.fg-bin .el-button+.el-button{margin-left:0}
.fg-bin article{border:1px solid var(--el-border-color);background:var(--el-bg-color);padding:4px 14px 12px;border-radius:10px;margin:12px 0}
.fg-bin article.match{background:#fff4c4;color:#684608;border-color:#efc34c;--el-text-color-regular:#684608}
.fg-bin article.selected{border-color:var(--el-color-primary);box-shadow:inset 4px 0 var(--el-color-primary)}
.fg-bin .shortage{color:var(--el-color-danger)}
.fg-bin p{line-height:1.6;margin:8px 0}
.fg-part .el-input{max-width:170px;min-width:88px;flex:1}
.fg-part .el-select{flex:1.5;min-width:116px}
.fg-bin footer{position:sticky;bottom:0;z-index:2;background:var(--el-bg-color);padding:12px 6px;border-top:1px solid var(--el-border-color)}
.fg-bin :deep(.el-alert__title){word-break:break-all}
</style>
