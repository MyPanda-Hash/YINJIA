<template>
  <main class="finish-page" :class="{ embedded: receipt }" v-loading="busy">
    <header v-if="!receipt" class="fg-title">
      <h2>{{ tt('成品打码') }}</h2>
      <el-button :disabled="busy" @click="refresh">{{ tt('刷新') }}</el-button>
    </header>

    <section v-if="!current || !receipt" class="fg-box">
      <form v-if="!receipt" class="fg-search" @submit.prevent="search">
        <el-input v-model="keyword" size="large" clearable :disabled="busy"
          :placeholder="tt('工单号、入库单号、产品编码或箱码')" @clear="search" />
        <el-button v-if="native" size="large" :disabled="busy" @click="scan">{{ tt('扫码') }}</el-button>
        <el-button type="primary" size="large" native-type="submit" :disabled="busy">{{ tt('查询') }}</el-button>
      </form>
      <template v-if="!current">
        <h3>{{ tt('选择入库批次') }}</h3>
        <p v-if="!rows.length && !busy">{{ tt('没有找到可打码的计件入库明细') }}</p>
        <button v-for="r in rows" :key="r.行id" type="button" class="fg-source" :disabled="busy" @click="selectRow(r)">
          <span class="fg-source-top"><b>{{ r.产品编码 }}</b><strong>{{ tt('可打') }} {{ r.可打数量 }} {{ r.计量单位 }}</strong></span>
          <span>{{ r.产品名称 }} · {{ r.规格型号 }}</span>
          <small>{{ r.入库单号 }} · {{ tt('批号') }} {{ r.批号 || '—' }}</small>
          <small v-if="r.工单号">{{ r.工单号 }}<template v-if="r.工单行号"> #{{ r.工单行号 }}</template></small>
        </button>
        <p v-if="!receipt && !keyword.trim() && rows.length === 60">{{ tt('显示最近60条，可扫码或输入完整单号定位') }}</p>
      </template>
    </section>

    <section v-if="current" class="fg-box">
      <div class="fg-heading">
        <h3>{{ current.产品编码 }} · {{ current.产品名称 }}</h3>
        <el-button v-if="!receipt || rows.length > 1" :disabled="busy" @click="back">{{ tt('换批次') }}</el-button>
      </div>
      <p>{{ current.入库单号 }} · {{ tt('批号') }} {{ current.批号 || '—' }}</p>
      <p v-if="current.工单号">{{ tt('工单号') }} {{ current.工单号 }}<template v-if="current.工单行号"> #{{ current.工单行号 }}</template></p>
      <p v-if="current.规格型号">{{ tt('规格型号') }} {{ current.规格型号 }}</p>
      <div class="fg-totals">
        <span>{{ tt('实收数量') }}<b>{{ current.实收数量 }}</b></span>
        <span>{{ tt('已打数量') }}<b>{{ current.已打数量 }}</b></span>
        <span>{{ tt('可打数量') }}<b>{{ current.可打数量 }} {{ current.计量单位 }}</b></span>
      </div>
    </section>

    <p v-if="notice" ref="noticeEl" role="status" class="fg-notice" :class="{ problem }">{{ notice }}</p>
    <template v-if="current">
      <section class="fg-box">
        <h3>{{ tt('产品标示卡') }}</h3>
        <div class="fg-fields">
          <label>{{ tt('标签纸') }}
            <el-select v-model="paper" size="large" :disabled="busy">
              <el-option label="70 × 50 mm" value="70x50" />
              <el-option label="100 × 75 mm" value="100x75" />
              <el-option label="75 × 100 mm" value="75x100" />
            </el-select>
          </label>
          <label>{{ tt('卡片版式') }}
            <el-select v-model="withQr" size="large" :disabled="busy">
              <el-option :label="tt('每箱唯一码')" :value="true" />
              <el-option :label="tt('原版无二维码')" :value="false" />
            </el-select>
          </label>
          <label v-if="!native" class="fg-wide">{{ tt('打印方式') }}
            <el-radio-group v-model="channel" :disabled="busy">
              <el-radio-button value="page">{{ tt('本机打印') }}</el-radio-button>
              <el-radio-button value="station">{{ tt('车间打印站') }}</el-radio-button>
            </el-radio-group>
          </label>
        </div>
        <p v-if="!withQr">{{ tt('原版保留箱码记录，纸面不印二维码') }}</p>
        <p v-if="channel === 'station'">{{ tt('请在自动打印中启用一台支持成品打码的打印站') }}</p>
        <template v-if="current.可打数量 > 0">
          <div class="fg-fields">
            <label class="fg-wide">{{ tt('炭棒尺寸') }}
              <el-input v-model="spec" size="large" maxlength="80" :disabled="busy" :placeholder="tt('请核对炭棒尺寸')" />
            </label>
            <label>{{ tt('炭棒日期') }}
              <input type="date" v-model="carbon" :disabled="busy" :max="assembly || today" />
            </label>
            <label>{{ tt('组装日期') }}
              <input type="date" v-model="assembly" :disabled="busy" :max="today" />
            </label>
            <div v-if="days.length" class="fg-wide">
              <small>{{ tt('对应工单的灌料日期') }}</small>
              <button v-for="day in days" :key="day" class="fg-choice" :disabled="busy" @click="carbon=day">{{ day }}</button>
            </div>
            <label>{{ tt('本次打码数量') }}
              <el-input v-model="qty" size="large" inputmode="numeric" maxlength="9" :disabled="busy" />
            </label>
            <label>{{ tt('每箱数量') }}
              <el-input v-model="perBox" size="large" inputmode="numeric" maxlength="9" :disabled="busy" placeholder="PCS/CTN" />
            </label>
          </div>
          <div v-if="!plan.error" class="fg-plan">
            <span>{{ tt('整箱') }} <b>{{ plan.full }}</b> × {{ perBox }}</span>
            <span v-if="plan.tail">{{ tt('尾箱') }} <b>{{ plan.tail }}</b> {{ current.计量单位 }}</span>
            <strong>{{ copies(plan.count) }}</strong>
          </div>
          <p v-if="validation" class="fg-hint">{{ validation }}</p>
          <el-button type="primary" class="fg-next" size="large" :disabled="busy || !!validation" @click="preview">
            {{ tt('预览标示卡') }}
          </el-button>
        </template>
        <p v-else-if="current.可打数量 < 0" class="problem">{{ tt('已打数量超过当前实收数量，请先核对入库单') }}</p>
        <p v-else>{{ tt('本批已全部打码，可在下方按原箱码补打') }}</p>
      </section>

      <section v-if="groups.length" class="fg-box">
        <h3>{{ tt('打码记录') }}</h3>
        <p>{{ tt('补打沿用原箱码、日期和数量，可切换纸张及版式') }}</p>
        <details v-for="g in groups" :key="g.单据编号" :open="g.boxes.some(x => x.箱码 === scanned)">
          <summary>{{ g.打码时间 }} · {{ g.本次数量 }} {{ current.计量单位 }} · {{ copies(g.boxes.length) }}</summary>
          <p>{{ tt('炭棒尺寸') }} {{ g.炭棒尺寸 }} · {{ tt('炭棒日期') }} {{ g.炭棒日期 }} · {{ tt('组装日期') }} {{ g.组装日期 }}</p>
          <el-button v-if="g.boxes.length>1" :disabled="!allowPrint || busy || current.可打数量 < 0"
            @click="askReprint(g)">{{ tt('补打本组') }} · {{ copies(g.boxes.length) }}</el-button>
          <div v-for="box in g.boxes" :key="box.箱码" class="fg-history" :class="{ matched: scanned === box.箱码 }">
            <div><b>#{{ box.箱序号 }} · {{ box.装箱数量 }} PCS/CTN</b>
              <small>{{ tt('打印次数') }} {{ box.打印次数 }}</small>
              <code>{{ box.箱码 }}</code>
            </div>
            <el-button :disabled="!allowPrint || busy || current.可打数量 < 0" @click="askReprint(g,box)">{{ tt('补打') }}</el-button>
          </div>
        </details>
      </section>
    </template>

    <el-dialog v-model="confirming" append-to-body :close-on-click-modal="false" :close-on-press-escape="!busy"
      :show-close="!busy" destroy-on-close width="min(460px, 94vw)" top="5vh"
      :title="repeat ? tt('确认补打') : tt('预览标示卡')">
      <div class="fg-proof">
        <p v-if="repeat">{{ repeat.产品编码 }} · {{ repeat.产品名称 }}<br>{{ tt('炭棒尺寸') }} {{ repeat.炭棒尺寸 }}
          <br>{{ tt('组装日期') }} {{ repeat.组装日期 }} · {{ tt('炭棒日期') }} {{ repeat.炭棒日期 }}
          <br>{{ repeat.box ? '#' + repeat.box.箱序号 + ' · ' + repeat.box.装箱数量 + ' PCS/CTN' : copies(repeat.boxes.length) }}</p>
        <template v-else>
          <el-alert v-if="previewHint" type="warning" :closable="false" :title="tt(previewHint)" />
          <p v-else>{{ tt('样张不占数量，确认后每箱生成独立箱码') }}</p>
          <div v-for="l in samples" :key="l.箱序号">
            <b>{{ tt(l.装箱数量 < Number(perBox) ? '尾箱' : '整箱') }} · {{ l.装箱数量 }} PCS/CTN</b>
            <div :class="['fg-sample',{ tall: l.纸高 > l.纸宽 }]">
              <img :src="l.成品卡图" :alt="tt('产品标示卡')" />
            </div>
          </div>
        </template>
      </div>
      <template #footer>
        <div class="fg-confirm">
          <small>{{ paper }} mm · {{ tt(withQr ? '每箱唯一码' : '原版无二维码') }} · {{ tt(channel==='page' ? '本机打印' : '车间打印站') }}</small>
          <el-button :disabled="busy" @click="confirming=false">{{ tt('取消') }}</el-button>
          <el-button type="primary" :loading="busy" :disabled="!allowPrint || busy || !!previewHint" @click="print">
            {{ repeat ? tt('确认补打') : tt('确认打印') + ' · ' + copies(plan.count) }}
          </el-button>
        </div>
      </template>
    </el-dialog>
  </main>
</template>

<script setup>
import { computed, onMounted, onDeactivated, ref, nextTick } from 'vue'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'
import { canDo, canPanelDo } from '@core/auth/panelAccess'
import request from '@core/request'
import { unwrapStrict, errMsg } from '@core/panel-engine'
import { printInPage } from '@core/panel/printChannel'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { finishQuery, packPlan, finishRequestId, finishGroups, cardHtml } from '@/business/finishLabel'

const props = defineProps({ receipt: { type: String, default: '' } })
const user = useUserStore()
const allowPrint = computed(() => props.receipt
  ? canPanelDo(user,'FINISH_IN','print') || canPanelDo(user,'FINISH_IN','export')
  : canDo(user,'FINISH_LABEL','print'))
const native = hasNativeScan()
const keyword = ref(''), rows = ref([]), current = ref(null), groups = ref([]), scanned = ref('')
const busy = ref(false), problem = ref(false), notice = ref(''), noticeEl = ref(null)
const today = ref(''), days = ref([]), spec = ref(''), carbon = ref(''), assembly = ref('')
const perBox = ref(''), qty = ref(''), paper = ref('70x50'), withQr = ref(true)
const channel = ref(props.receipt ? 'page' : 'station')
const previewHint = ref('')
const confirming = ref(false), repeat = ref(null), samples = ref([])
const plan = computed(() => packPlan(qty.value,perBox.value,current.value?.可打数量))
const validation = computed(() => {
  if (!spec.value.trim()) return tt('请核对炭棒尺寸')
  if (!carbon.value || !assembly.value) return tt('请填写炭棒日期和组装日期')
  if (carbon.value > assembly.value || assembly.value > today.value) return tt('炭棒日期不能晚于组装日期，组装日期不能晚于今天')
  if (!perBox.value) return tt('请填写每箱数量')
  return plan.value.error ? tt(plan.value.error) : ''
})
const base = '/px/finishLabel/'
const get = async (path,params) => unwrapStrict(await request.get(base+path,{params}))
const post = async (path,data) => unwrapStrict(await request.post(base+path,data,{timeout:60000}))
const copies = n => tt('共 {n} 张标示卡').replace('{n}', n)
let requestId = ''

async function tell(text, error=false) {
  problem.value=error
  notice.value=text
  await nextTick()
  noticeEl.value?.scrollIntoView({block:'nearest'})
}
async function run(work) {
  if (busy.value) return
  busy.value=true
  notice.value=''
  try { await work() }
  catch(e) { await tell(tt(errMsg(e)),true) }
  finally { busy.value=false }
}
function clearSelection() {
  current.value=null
  groups.value=[]
  samples.value=[]
  confirming.value=false
  scanned.value=''
}
function back() {
  clearSelection()
  notice.value=''
}
async function loadRow(row, preserve=false) {
  const data=await get('details',{id:row.行id})
  const oldTotal=current.value?.已打数量
  current.value=data.明细
  groups.value=finishGroups(data.记录)
  days.value=data.炭棒日期候选
  today.value=data.今天
  // 打印站不可用或只做补打时保留本次输入，防止重试时误把剩余数量全部打完。
  if (!preserve || current.value.已打数量 !== oldTotal) {
    qty.value=String(Math.max(0,Math.floor(data.明细.可打数量)))
  }
  if (!preserve) {
    const last=groups.value[0]
    const model=(data.明细.规格型号 || '').trim()
    spec.value=last?.炭棒尺寸 || (/^\d+(?:\.\d+)?\s*[*xX×]\s*\d+(?:\.\d+)?\s*[*xX×]\s*\d+(?:\.\d+)?$/.test(model) ? model : '')
    carbon.value=days.value.length === 1 ? days.value[0] : ''
    assembly.value=data.组装日期 || last?.组装日期 || ''
    perBox.value=String(last?.每箱数量 || '')
  }
  requestId=finishRequestId()
}
function selectRow(row) { return run(() => loadRow(row)) }
function search() {
  return run(async () => {
    clearSelection()
    rows.value=[]
    const params=finishQuery(keyword.value, props.receipt)
    rows.value=await get('list',params)
    if (params.q?.startsWith('FG1:') || params.q?.includes('@FG2:')) scanned.value=params.q
    if (rows.value.length===1) await loadRow(rows.value[0])
  })
}
async function scan() {
  const r=await scanOnce()
  if (r.ok) { keyword.value=r.text.trim(); await search() }
  else if (r.reason!=='cancelled') await tell(tt('扫码失败，请重试'),true)
}
function refresh() { return current.value ? selectRow(current.value) : search() }
function payload() {
  const r=current.value
  return {
    行id:r.行id,入库单号:r.入库单号,产品编码:r.产品编码,批号:r.批号,已打数量:String(r.已打数量),
    本次数量:qty.value,每箱数量:perBox.value,炭棒尺寸:spec.value.trim(),炭棒日期:carbon.value,组装日期:assembly.value,
    带二维码:withQr.value,纸张:paper.value,通道:channel.value,请求号:requestId,
  }
}
function preview() {
  if (validation.value) return
  return run(async () => {
    repeat.value=null
    const result=await post('preview',payload())
    previewHint.value=result.预览提示 || ''
    samples.value=result.标签
    confirming.value=true
  })
}
function askReprint(group,box) {
  previewHint.value=''
  repeat.value={...group,box}
  confirming.value=true
}
function print() {
  if (!allowPrint.value || !confirming.value || previewHint.value) return
  return run(async () => {
    const old=repeat.value
    const data=payload()
    if (old) { data.打码单号=old.单据编号; data.箱码=old.box?.箱码 || '' }
    try {
      const result=await post(old ? 'reprint' : 'print',data)
      const sent=result.标签 ? printInPage(tt('产品标示卡'),cardHtml(result.标签)) : false
      const status=result.标签 ? tt(sent ? '已交给本机打印，如未出纸请补打' : '未能打开打印，请到打码记录补打')
        : tt(result.在线 ? '已发送到打印站' : '已加入打印缓存，站点上线后打印') + ' · ' + result.站点
      await tell(status + ' · ' + copies(result.张数),!!result.标签 && !sent)
    } catch(e) {
      await tell(tt(errMsg(e)) + ' · ' + tt('请先核对打码记录，避免重复打印'),true)
    } finally {
      confirming.value=false
      try {
        await loadRow(current.value,true)
        const i=rows.value.findIndex(r=>r.行id===current.value.行id)
        if (i>=0) rows.value[i]=current.value
      } catch {
        clearSelection()
        await tell(tt('请刷新并核对打码记录'),true)
      }
    }
  })
}
onMounted(search)
onDeactivated(() => { confirming.value=false })
</script>

<style scoped>
.finish-page { max-width:760px; margin:auto; padding:12px; color:var(--el-text-color-primary); font-size:14px; line-height:1.5; overflow-wrap:anywhere }
.finish-page.embedded { max-width:none; padding:0 6px; max-height:75vh; overflow:auto }
.fg-title,.fg-heading,.fg-source-top,.fg-search,.fg-history,.fg-plan { display:flex; align-items:center; justify-content:space-between; gap:8px }
.fg-title h2,.fg-heading h3,.fg-box h3 { margin:0; font-size:16px }
.fg-title h2 { font-size:19px }
.fg-search { margin-bottom:12px }
.fg-search :deep(.el-input) { flex:1; min-width:0 }
.fg-search .el-button { padding-inline:12px; margin:0 }
.fg-box { margin:10px 0; padding:14px; border:1px solid var(--el-border-color-lighter); border-radius:10px; background:var(--el-bg-color) }
.fg-source { display:grid; width:100%; gap:4px; text-align:left; padding:14px 0; background:none; font:inherit; color:inherit; border:0; border-bottom:1px solid var(--el-border-color-light); cursor:pointer }
.fg-source:hover,.fg-history.matched { background:var(--el-color-primary-light-9) }
.fg-source strong,.fg-totals span:last-child b,.fg-plan strong { color:var(--el-color-primary) }
.fg-box p,.fg-box small { color:var(--el-text-color-secondary); font-size:13px; margin:6px 0 0 }
.fg-source small { margin:0 }
.fg-totals { display:grid; grid-template-columns:repeat(3,1fr); padding:10px; margin-top:12px; background:var(--el-fill-color-light); border-radius:7px; gap:6px; font-size:13px }
.fg-totals b { display:block; font-size:17px; font-variant-numeric:tabular-nums }
.fg-notice,.fg-plan { margin-top:12px; padding:10px; border-radius:6px; background:var(--el-color-primary-light-9); color:var(--el-color-primary-dark-2); flex-wrap:wrap }
.fg-box .problem,.fg-notice.problem { color:var(--el-color-danger); background:var(--el-color-danger-light-9) }
.fg-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin-top:12px }
.fg-wide { grid-column:1/-1 }
.fg-fields label { display:flex; flex-direction:column; gap:5px; min-width:0 }
.fg-fields input[type=date] { box-sizing:border-box; display:block; width:100%; height:40px; min-width:0; padding:0 5px; color:inherit; font:inherit; background:var(--el-bg-color); border:1px solid var(--el-border-color); border-radius:5px }
.fg-choice { background:var(--el-color-primary-light-9); color:var(--el-color-primary); margin:4px; padding:8px; border:none; border-radius:4px; cursor:pointer }
.fg-next { width:100%; margin-top:12px }
.fg-proof { max-height:58vh; overflow:auto }
.fg-proof p { margin:0 0 8px; line-height:1.7 }
.fg-sample { margin:10px auto; position:relative; width:100%; aspect-ratio:70/50; box-shadow:inset 0 0 0 1px #ddd }
.fg-sample img { width:100%; display:block; outline:1px solid #ddd }
.fg-sample.tall { aspect-ratio:100/75 }
.fg-sample.tall img { width:75%; position:absolute; top:50%; left:50%; transform:translate(-50%,-50%) rotate(-90deg) }
.fg-confirm small { display:block; margin-bottom:10px; text-align:left }
.fg-box summary { cursor:pointer; padding:12px 0; font-weight:600 }
.fg-history { padding:10px 0; border-top:1px solid var(--el-border-color-lighter); margin-top:8px }
.fg-history code,.fg-history small { font-size:12px; display:block; overflow-wrap:anywhere }
.fg-history>div { min-width:0 }
@media (max-width:480px) {
  .finish-page { padding:6px 8px }
  .fg-box { padding:12px }
  .fg-fields { gap:10px }
  .fg-fields :deep(.el-select__wrapper) { padding:6px 8px; font-size:14px }
}
@media (max-width:350px) {
  .fg-fields { grid-template-columns:minmax(0,1fr) }
  .fg-search { flex-wrap:wrap }
}
</style>
