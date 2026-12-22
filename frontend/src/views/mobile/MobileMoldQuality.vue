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
        <el-date-picker v-model="day" size="large" type="date" :clearable="false" value-format="YYYY-MM-DD" />
      </div>
      <MoldProductPicker :headers="qualityHeaders" :panel-code="panel" :date="day" :disabled="busy" :allow-select="canAdd"
        @select="selectOrder" @open="open">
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
          <label>{{ tt('生产日期') }}<input v-model="head.生产日期" type="date"></label>
          <el-button v-if="editable" :disabled="busy" @click="refreshStandards">{{ tt('取成型工艺清单') }}</el-button>
          <p v-if="stopLine" class="mq-alert" role="alert">{{ tt('炭棒表观出现严重粘模或明显脱粉情况，需马上停止生产，已生产的产品暂时隔离标示（红色）。') }}</p>
          <section v-for="c in samples" :key="c.key">
            <strong>{{ tt(c.label) }} {{ c.unit && !c.label.toLowerCase().includes(c.unit.toLowerCase()) ? c.unit : '' }}</strong>
            <div class="mq-note">{{ rangeText(c.standard, tt) }}</div>
            <div v-for="r in c.entries" :key="r.样品序号" class="mq-reading">
              {{ r.样品序号 }}
              <template v-if="isCheckColumn(c)">
                <span class="mq-options">
                  <label v-for="o in checkOptions(c)" :key="o">
                    <input type="checkbox" :aria-label="tt(o)" :checked="checked(r,o)" @change="check(r,o)"> {{ tt(o) }}
                  </label>
                </span>
              </template>
              <input v-else v-model="r.实测数值" maxlength="100" :aria-label="tt(c.label) + r.样品序号" :placeholder="tt('实测数值')">
            </div>
          </section>
          <label>{{ tt('检验结果') }}<input v-model="head.总结论" maxlength="100"></label>
          <label>{{ tt('检验员') }}<b>{{ head.检验员 || user.realName }}</b></label>
        </template>
        <template v-else>
          <section v-for="(row,i) in items" :key="i">
            <strong>{{ row.编号1 }}　{{ row.型号1 }}</strong>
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
          <el-button v-if="editable && head.单据编号" size="large" :disabled="busy" @click="adding=true">{{ tt('新增巡线记录') }}</el-button>
        </template>
      </fieldset>
      <footer v-if="editable">
        <el-button size="large" :loading="busy" @click="save(false)">{{ tt('保存') }}</el-button>
        <el-button size="large" type="primary" :loading="busy" @click="save(true)">{{ tt('提交审批') }}</el-button>
      </footer>
    </template>
    <el-dialog v-model="adding" destroy-on-close append-to-body width="94vw" :title="tt('选择在产产品')">
      <MoldProductPicker :headers="qualityHeaders" :panel-code="panel" :date="head?.单据日期" @select="selectOrder">
        <template #scan="{scan}"><el-button v-if="native" @click="scanProduct(scan)">{{ tt('扫码') }}</el-button></template>
      </MoldProductPicker>
    </el-dialog>
  </main>
</template>

<script setup>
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
import { columnsOf, isCheckColumn, isFillableCell, mergeFetchedColumns } from '@/core/qc/firstInspCols.js'
import { localDay, mergeMoldHead, rodCode, patrolRow, patrolHeader, patrolValues, rangeText, checkOptions, stopOptions } from '@/core/qc/moldStandards.js'

const route = useRoute(), user = useUserStore(), native = hasNativeScan()
const qualityHeaders = computed(()=>({'X-Mobile-Page':route.meta.panelCode}))
const panel = computed(()=>route.meta.dataPanelCode)
const patrol = computed(()=>panel.value === 'QC_LINE_PATROL')
const canAdd = computed(()=>canPanelDo(user,route.meta.panelCode,'add'))
const day = ref(localDay()), head = ref(null), documents = ref([]), dirty = ref(false)
const busy = ref(false), adding = ref(false), more = ref(false), listing = ref(false)
const items = computed(()=>head.value?.detail?.items || [])
const editable = computed(()=>head.value && (!head.value.单据状态 || head.value.单据状态 === '草稿') &&
  (canAdd.value || canPanelDo(user,route.meta.panelCode,'modify')))
const samples = computed(()=>columnsOf(items.value).map(c => ({...c, entries:items.value.filter(row =>
  row.行类型 === '样品' && (row.检验列 || row.检验项目) === c.key &&
  isFillableCell(parseInt(row.样品序号,10),c))})))
const stopLine = computed(()=>items.value.some(r => stopOptions.some(o => checked(r,o))))
let source, requestId, seq = 0, page = 0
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
  try { await fn() } catch (e) { ElMessage.error(e?.message || tt('操作失败')) }
  finally { busy.value = false }
}
async function listDocs(reset = true) {
  const id = ++seq
  if (reset) { page = 0; documents.value = []; more.value = false }
  listing.value = true
  try {
    const data = unwrap(await request.post('/px/queryFormDataList',{panelCode:panel.value,
      condition:{_dateFrom:day.value,_dateTo:day.value},pageNo:page+1,pageSize:20},{headers:qualityHeaders.value}))
    if (id !== seq) return
    page++
    documents.value = documents.value.concat(data.list || [])
    more.value = documents.value.length < data.totalSize
  } catch(e) { if (id === seq) ElMessage.error(e.message) }
  finally { if (id === seq) listing.value = false }
}
watch([panel, day],()=>{ head.value = null; dirty.value = false; adding.value = false; listDocs() },{immediate:true})
async function scanProduct(scan) {
  try {
    const result = await scanOnce({formats:['QR_CODE','CODE_128','CODE_39']})
    if (result.ok) await scan(result.text)
  } catch(e) { ElMessage.error(e.message) }
}
async function read(no) {
  if (!no) throw new Error(tt('未返回单据编号'))
  const doc = unwrap(await request.get('/px/getFormDescriptor',{
    headers:qualityHeaders.value,params:{panelCode:panel.value,code:no}
  }))
  if (!doc?.data?.单据编号) throw new Error(tt('未找到单据'))
  const rows = doc.detailData?.items
  if (!Array.isArray(rows)) throw new Error(tt('单据明细加载失败'))
  head.value = {...doc.data,detail:{items:rows}}
  dirty.value = false
}
function open(no) { return guarded(()=>read(no)) }
function selectOrder(row) {
  return guarded(async()=>{
    const line = {工单号:row.工单号, 工单行号:row.工单行号, 工艺清单单号:row.工艺清单单号}
    if (!patrol.value) {
      const created = unwrap(await request.post('/qc/firstInsp/fromWoLine',line,{headers:qualityHeaders.value}))
      await read(created.编号)
      return
    }
    if (!head.value) {
      source = line
      requestId = finishRequestId()
      head.value = {单据日期:day.value,detail:{items:[]}}
    }
    items.value.push(patrolRow(row,items.value.length+1,user.realName,day.value))
    dirty.value = true
    adding.value = false
  })
}
function refreshStandards() {
  return guarded(async()=>{
    const h=head.value
    const data=unwrap(await request.get('/qc/firstInsp/fromMoldProc',{headers:qualityHeaders.value,params:{productCode:h.产品编码,moldProcNo:h.工艺清单单号 || undefined}}))
    if (!data.moldProcNo || !mergeMoldHead(h,{...data.head,工艺清单单号:data.moldProcNo}))
      throw new Error(tt('未匹配工艺清单'))
    mergeFetchedColumns(h,data.rows || [])
    dirty.value=true
  })
}
async function save(submit) {
  if (!editable.value || busy.value) return
  if (submit && !await confirmAction('确认提交审批？')) return
  await guarded(async()=>{
    const h=head.value
    let no=h.单据编号
    if (!no && patrol.value) {
      const data=unwrap(await request.post('/qc/mold/firstPatrolSave',{requestId,source,formData:h},{headers:qualityHeaders.value}))
      no=data.编号
    } else {
      const {单据状态,审核人,审核时间,单据编号,...formData}=h
      if (!patrol.value) formData.检验员 ||= user.realName
      const saved=unwrap(await request.post('/px/callButton',{panelCode:panel.value,buttonName:'保存',formData:{...formData,编号:no}},{headers:qualityHeaders.value}))
      no=saved.编号 || no
    }
    if (!no) throw new Error(tt('未返回单据编号'))
    h.单据编号=no
    dirty.value=false
    if (submit) unwrap(await request.post('/px/callButton',{panelCode:panel.value,buttonName:'提交审批',formData:{编号:no}},{headers:qualityHeaders.value}))
    await read(no)
    ElMessage.success(tt(submit?'已提交审批':'已保存'))
  })
}
async function confirmAction(msg) {
  try { await ElMessageBox.confirm(tt(msg),tt('提示')); return true } catch { return false }
}
function leave() { return !busy.value && (!dirty.value || confirmAction('放弃未保存的修改？')) }
async function back() { if (await leave()) { head.value=null; dirty.value=false; listDocs() } }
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
input:not([type=checkbox]){font-size:16px;color:inherit;box-sizing:border-box;padding:9px;width:52%;min-width:0;min-height:44px;border:1px solid var(--el-border-color);border-radius:6px;background:var(--el-bg-color)}
.mq-options{display:grid;gap:10px;min-width:70%}
.mq-options label{justify-content:flex-start;margin:0;min-height:36px}
.mq-options input{width:20px;height:20px;vertical-align:middle}
.mq-alert{padding:12px;color:var(--el-color-danger);background:var(--el-color-danger-light-9)}
footer{position:sticky;bottom:0;padding:10px 0;background:var(--el-bg-color)}
footer .el-button{flex:1;margin:0}
</style>
