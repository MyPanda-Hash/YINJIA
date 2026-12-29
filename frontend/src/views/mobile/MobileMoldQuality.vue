<template>
  <main class="mq">
    <header>
      <el-button v-if="head" @click="back">{{ tt('返回') }}</el-button>
      <h2>{{ tt(patrol ? '成型巡线' : '首件确认') }}</h2>
      <span v-if="head">{{ tt(head.单据状态 || '草稿') }}</span>
    </header>
    <template v-if="!head">
      <div v-if="patrol" class="mq-day">
        <label>{{ tt('巡线日期') }}</label>
        <el-date-picker v-model="day" size="large" type="date" :disabled="busy" :clearable="false" value-format="YYYY-MM-DD" />
      </div>
      <MoldProductPicker :headers="qualityHeaders" :panel-code="panel" :date="day" :disabled="busy" :allow-select="canAdd"
        :normalize-keyword="moldKeyword" @select="selectOrder" @open="open">
        <template #scan="{scan}"><el-button v-if="native" size="large" @click="scanProduct(scan)">{{ tt('扫码') }}</el-button></template>
      </MoldProductPicker>
      <h3>{{ tt('当天记录') }}</h3>
      <button v-for="(row,i) in documents" :key="i" type="button" class="mq-doc" :disabled="busy"
        @click="open(row.单据编号 || row.编号)">
        <b>{{ row.单据编号 || row.编号 }}</b> {{ row.产品编码 }} · {{ tt(row.单据状态 || '草稿') }}
      </button>
      <el-button v-if="more" :loading="listing" @click="listDocs(false)">{{ tt('加载更多') }}</el-button>
      <p v-if="!documents.length && !listing">{{ tt('暂无记录') }}</p>
    </template>
    <template v-else>
      <div class="mq-note">{{ head.单据编号 || tt('新增') }} · {{ head.单据日期 }}</div>
      <fieldset :disabled="!editable || busy" @input="dirty=true" @change="dirty=true">
        <template v-if="!patrol">
          <h3>{{ rodCode(head.产品编码) }}　{{ head.规格型号 }}</h3>
          <div class="mq-note">{{ head.工单号 }} #{{ head.工单行号 }} · {{ head.工艺清单单号 }}</div>
          <p v-if="needsC95Notice(head)" class="mq-alert" role="alert">{{ tt('C-95客户相关产品脱模后立马进行首件检验。') }}</p>
          <label>{{ tt('生产日期') }}<input v-model="head.生产日期" type="date"></label>
          <label>{{ tt('组别') }}<input v-model="head.生产线" maxlength="50"></label>
          <label v-for="f in firstInfoFields" :key="f.key">
            {{ tt(f.label) }}
            <select v-if="f.options" v-model="head[f.key]">
              <option value="">{{ tt('请选择') }}</option>
              <option v-if="head[f.key] && !f.options.includes(head[f.key])" :value="head[f.key]">{{ head[f.key] }}</option>
              <option v-for="o in f.options" :key="o" :value="o">{{ tt(o) }}</option>
            </select>
            <input v-else v-model="head[f.key]" maxlength="50">
          </label>
          <el-button v-if="editable" :disabled="busy" @click="refreshStandards">{{ tt('取成型工艺清单') }}</el-button>
          <p v-if="stopLine" class="mq-alert" role="alert">{{ tt('炭棒表观出现严重粘模或明显脱粉情况，需马上停止生产，已生产的产品暂时隔离标示（红色）。') }}</p>
          <section v-for="c in samples" :key="c.key">
            <strong>{{ tt(c.label) }} {{ c.unit && !c.label.toLowerCase().includes(c.unit.toLowerCase()) ? c.unit : '' }}</strong>
            <details v-if="editable && c.standardRow && !isCheckColumn(c)">
              <summary>{{ tt('标准') }} · {{ rangeText(c.standardRow.标准, tt) || '—' }}</summary>
              <el-input v-model="c.standardRow.标准" type="textarea" autosize maxlength="500" :aria-label="tt('标准')" :disabled="busy" @input="dirty=true" />
            </details>
            <div v-else class="mq-note">{{ rangeText(c.standard, tt) }}</div>
            <div v-for="r in c.entries" :key="r.样品序号" class="mq-reading">
              {{ r.样品序号 }}
              <template v-if="isCheckColumn(c)">
                <span class="mq-options">
                  <label v-for="o in checkOptions(c)" :key="o">
                    <input type="checkbox" :aria-label="tt(o)" :checked="checked(r,o)" @change="check(r,o)"> {{ tt(o) }}
                  </label>
                </span>
              </template>
              <input v-else v-model="r.实测数值" maxlength="500" :aria-label="tt(c.label) + r.样品序号" :placeholder="tt('实测数值')">
            </div>
          </section>
          <label>{{ tt('检验结果') }}<input v-model="head.总结论" maxlength="20"></label>
          <label>{{ tt('检验人') }}<b>{{ head.检验员 || (editable ? user.realName : '') }}</b></label>
        </template>
        <template v-else>
          <section v-for="(row,i) in items" :key="i">
            <strong>{{ row.编号1 }}　{{ row.型号1 }}</strong>
            <div v-if="editable" class="mq-note">{{ source.工单号 }} #{{ source.工单行号 }} · {{ source.工艺清单单号 }}</div>
            <div class="mq-note">{{ row.车间 }} · {{ row.巡线时间 }}</div>
            <label v-for="k in ['长度','内径','重量']" :key="k">
              <span>{{ tt(k) }} {{ k==='重量' ? 'g' : 'mm' }}<small>{{ rangeText(row[k+'标准1'], tt) || '—' }}</small></span>
              <input v-model="row[k+'实测1']" maxlength="50" :placeholder="tt('实测数值')">
            </label>
            <label v-for="k in patrolValues.slice(3)" :key="k">
              <span>{{ tt(k === '两液密度' ? patrolHeader : k) }}</span>
              <input v-model="row[k]" maxlength="50">
            </label>
            <label>{{ tt('巡线人员') }}<b>{{ row.巡线人员 }}</b></label>
          </section>
        </template>
        <label v-if="!editable">{{ tt('审核人') }}<b>{{ head.审核人 || '—' }}</b></label>
      </fieldset>
      <footer v-if="editable">
        <el-button v-if="patrol" size="large" type="primary" :disabled="!hasReading(items[0])" :loading="busy" @click="savePatrol">{{ tt('保存本次巡线') }}</el-button>
        <template v-else>
          <el-button size="large" :loading="busy" @click="saveFirst(false)">{{ tt('保存') }}</el-button>
          <el-button size="large" type="primary" :loading="busy" @click="saveFirst(true)">{{ tt('提交审批') }}</el-button>
        </template>
      </footer>
      <footer v-else-if="patrol && head.单据编号">
        <el-button size="large" :disabled="busy" @click="open(head.单据编号)">{{ tt('刷新') }}</el-button>
        <el-button v-if="canSubmitPatrol(user,pageCode,head)" size="large" type="primary" :loading="busy"
          @click="submitPatrol">{{ tt('提交审批') }}</el-button>
      </footer>
    </template>
  </main>
</template>

<script setup>
import { notifyPortalRefresh } from '@/business/portalRefresh.js'
import { computed, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'
import { canPanelDo } from '@/core/auth/panelAccess'
import { hasNativeScan, scanOnce } from '@/business/nativeScan'
import { finishRequestId } from '@/business/finishLabel'
import request from '@core/request'
import MoldProductPicker from '@/core/qc/MoldProductPicker.vue'
import { isCheckColumn, mergeFetchedColumns } from '@/core/qc/firstInspCols.js'
import { localDay, mergeMoldHead, rodCode, firstInfoFields, needsC95Notice, patrolHeader, patrolValues, rangeText, checkOptions, stopOptions } from '@/core/qc/moldStandards.js'
import { firstSamples, hasReading, moldKeyword, newPatrol, canSubmitPatrol, patrolSubmitBody } from './mobileMoldQuality.js'
import { patrolError } from '@/i18n/patrolDay.js'

const route = useRoute(), user = useUserStore(), native = hasNativeScan()
// PortalLayout 按路径缓存页签。离开时全局路由已改变，旧页签仍须使用自己的权限和单据类型。
const pagePath = route.path, pageCode = route.meta.panelCode
const qualityHeaders = { 'X-Mobile-Page': pageCode }
const panel = route.meta.dataPanelCode
const patrol = panel === 'QC_LINE_PATROL'
const canAdd = computed(()=>canPanelDo(user,pageCode,'add'))
const day = ref(localDay()), head = ref(null), documents = ref([]), dirty = ref(false)
const busy = ref(false), source = ref(null), more = ref(false), listing = ref(false)
const items = computed(()=>head.value?.detail?.items || [])
const editable = computed(()=>{
  if (!head.value) return false
  if (patrol) return canAdd.value && !!source.value && !head.value.单据编号
  return (!head.value.单据状态 || head.value.单据状态 === '草稿') &&
    (canAdd.value || canPanelDo(user,pageCode,'modify'))
})
const samples = computed(()=>firstSamples(items.value))
const stopLine = computed(()=>items.value.some(r => stopOptions.some(o => checked(r,o))))
let requestId, seq = 0, page = 0
function values(row) { return String(row.实测数值 || '').split(/[、,，;；]/).map(x=>x.trim()).filter(Boolean) }
function checked(row, value) { return values(row).includes(value) }
function check(row,value) {
  const opts = new Set(values(row))
  if (!opts.delete(value)) opts.add(value)
  dirty.value = true
  row.实测数值 = [...opts].join('、')
  if (opts.has(value) && stopOptions.includes(value)) ElMessage.warning(tt('炭棒表观出现严重粘模或明显脱粉情况，需马上停止生产，已生产的产品暂时隔离标示（红色）。'))
}
function unwrap(res) {
  if (res.code !== 200) throw new Error(res.message || tt('操作失败'))
  return res.data
}
async function guarded(fn) {
  if (busy.value) return
  busy.value = true
  try { await fn() } catch (e) {
    const msg = e?.response?.data?.message || (patrol && e?.response?.status === 409
      ? '巡线单状态或内容已变化，请刷新后核对' : e?.message)
    if (msg === '今日首件已变化，请刷新工单列表后核对') ElMessage.warning(tt(msg))
    else ElMessage.error(patrolError(msg, tt) || tt('操作失败'))
  }
  finally { busy.value = false }
}
async function listDocs(reset = true) {
  const id = ++seq
  if (reset) { page = 0; documents.value = []; more.value = false }
  listing.value = true
  try {
    const data = unwrap(await request.post('/px/queryFormDataList',{panelCode:panel,
      condition:{_dateFrom:day.value,_dateTo:day.value},pageNo:page+1,pageSize:20},{headers:qualityHeaders}))
    if (id !== seq) return
    page++
    documents.value = documents.value.concat(data.list || [])
    more.value = documents.value.length < data.totalSize
  } catch(e) { if (id === seq) ElMessage.error(e.message) }
  finally { if (id === seq) listing.value = false }
}
function showList() {
  head.value = null
  dirty.value = false
  source.value = null
  listDocs()
}
watch([()=>route.path===pagePath, day], ([active])=>{
  if (active) showList()
  else ++seq
}, {immediate:true})
async function scanProduct(scan) {
  try {
    const result = await scanOnce({formats:['QR_CODE','CODE_128','CODE_39']})
    if (result.ok) await scan(result.text)
  } catch(e) { ElMessage.error(e.message) }
}
async function read(no) {
  if (!no) throw new Error(tt('未返回单据编号'))
  const doc = unwrap(await request.get('/px/getFormDescriptor',{
    headers:qualityHeaders,params:{panelCode:panel,code:no}
  }))
  if (!doc?.data?.单据编号) throw new Error(tt('未找到单据'))
  const rows = doc.detailData?.items
  if (!Array.isArray(rows)) throw new Error(tt('单据明细加载失败'))
  head.value = {...doc.data,detail:{items:rows}}
  if (!patrol) head.value.生产日期 = String(head.value.生产日期 || head.value.检验日期 || head.value.单据日期 || '').slice(0,10)
  dirty.value = false
}
function open(no) { return guarded(()=>read(no)) }
function selectOrder(row) {
  return guarded(async()=>{
    const line = {工单号:row.工单号, 工单行号:row.工单行号, 工艺清单单号:row.工艺清单单号}
    if (!patrol) {
      const created = unwrap(await request.post('/qc/firstInsp/fromWoLine',{...line,已有单号:row.已有单号 || ''},{headers:qualityHeaders}))
      await read(created.编号)
      return
    }
    source.value = line
    requestId = finishRequestId()
    head.value = newPatrol(row,day.value,user.realName)
  })
}
function refreshStandards() {
  return guarded(async()=>{
    const h=head.value
    const data=unwrap(await request.get('/qc/firstInsp/fromMoldProc',{headers:qualityHeaders,params:{productCode:h.产品编码,moldProcNo:h.工艺清单单号 || undefined}}))
    if (!data.moldProcNo || !mergeMoldHead(h,{...data.head,工艺清单单号:data.moldProcNo}))
      throw new Error(tt('未匹配工艺清单'))
    mergeFetchedColumns(h,data.rows || [])
    dirty.value=true
  })
}
function savePatrol() {
  if (!patrol || !editable.value || items.value.length !== 1 || !hasReading(items.value[0])) return
  return guarded(async()=>{
    // 每次选产品生成一次请求号，网络失败重试沿用同一请求号。
    const data = unwrap(await request.post('/qc/mold/firstPatrolSave',{
      requestId, source:source.value, formData:head.value,
    },{headers:qualityHeaders}))
    if (!data?.编号) throw new Error(tt('未返回单据编号'))
    ElMessage.success([tt('已保存'),data.编号,data.行号 && '#' + data.行号].filter(Boolean).join(' · '))
    // 已有回执就退出追加模式。即使重读失败也保留录入值，只能按单号刷新。
    head.value.单据编号 = data.编号
    dirty.value = false
    await read(data.编号)
  })
}
function submitPatrol() {
  if (!patrol || !canSubmitPatrol(user,pageCode,head.value)) return
  return guarded(async()=>{
    const body = patrolSubmitBody(head.value)
    if (!await confirmAction('已核对全部巡线记录，确认提交整单审批？')) return
    unwrap(await request.post('/px/callButton',body,{headers:qualityHeaders}))
    notifyPortalRefresh()
    ElMessage.success(tt('已提交审批'))
    showList()
  })
}
async function saveFirst(submit) {
  if (patrol || !editable.value || busy.value) return
  if (submit && !await confirmAction('确认提交审批？')) return
  await guarded(async()=>{
    const h=head.value
    const {单据状态,审核人,审核时间,单据编号,...formData}=h
    formData.检验员 ||= user.realName
    const saved=unwrap(await request.post('/px/callButton',{panelCode:panel,buttonName:'保存',formData:{...formData,编号:单据编号}},{headers:qualityHeaders}))
    const no=saved.编号 || 单据编号
    if (!no) throw new Error(tt('未返回单据编号'))
    h.单据编号=no
    dirty.value=false
    if (submit) {
      unwrap(await request.post('/px/callButton',{panelCode:panel,buttonName:'提交审批',formData:{编号:no}},{headers:qualityHeaders}))
      notifyPortalRefresh()
    }
    await read(no)
    ElMessage.success(tt(submit?'已提交审批':'已保存'))
  })
}
async function confirmAction(msg) {
  try { await ElMessageBox.confirm(tt(msg),tt('提示')); return true } catch { return false }
}
function leave() { return !busy.value && (!dirty.value || confirmAction('放弃未保存的修改？')) }
async function back() { if (await leave()) showList() }
onBeforeRouteLeave(leave)
onBeforeRouteUpdate(leave)
</script>

<style scoped>
.mq{max-width:680px;margin:auto;padding:12px 14px 42px;color:var(--el-text-color-primary);overflow-wrap:anywhere}
header,footer,.mq-day,label,.mq-reading{display:flex;align-items:center;justify-content:space-between;gap:10px}
h2{font-size:21px;margin:12px 0}
.mq-day{margin-bottom:12px}
.mq-note,small{display:block;line-height:1.55;color:var(--el-text-color-secondary)}
.mq-doc{display:block;width:100%;border:0;border-bottom:1px solid var(--el-border-color);text-align:left;background:transparent;color:inherit;font:inherit;padding:14px 0}
fieldset{padding:0;margin:0;min-width:0;border:0}
section{padding:14px 0;border-bottom:1px solid var(--el-border-color)}
label,.mq-reading{margin:10px 0;line-height:1.4}
input:not([type=checkbox]),select{font-size:16px;color:inherit;box-sizing:border-box;padding:9px;width:52%;min-width:0;min-height:44px;border:1px solid var(--el-border-color);border-radius:6px;background:var(--el-bg-color)}
summary{padding:8px 0;line-height:1.55;cursor:pointer;color:var(--el-color-primary)}
.el-textarea :deep(textarea){font-size:16px;line-height:1.5}
.mq-options{display:grid;gap:10px;min-width:70%}
.mq-options label{justify-content:flex-start;margin:0;min-height:36px}
.mq-options input{width:20px;height:20px;vertical-align:middle}
.mq-alert{padding:12px;color:var(--el-color-danger);background:var(--el-color-danger-light-9)}
footer{position:sticky;bottom:0;padding:10px 0;background:var(--el-bg-color)}
footer .el-button{flex:1;margin:0}
</style>
