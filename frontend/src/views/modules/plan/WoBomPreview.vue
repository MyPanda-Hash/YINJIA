<template>
  <section class="bom-preview" :class="{ embedded, station }">
    <header>
      <strong>{{ order.工单号 }} #{{ order.工单行号 }}</strong>
      <span>{{ order.产品编码 || order.物料编码 }} · {{ order.产品名称 }}</span>
      <span>{{ order.产品规格 || order.规格型号 }}</span>
      <span>{{ tt('排产数量') }} <b>{{ order.排产数量 }}</b></span>
    </header>
    <el-tabs :model-value="kind" @update:model-value="switchKind">
      <el-tab-pane :label="tt('组装物料表')" :name="KIND_ASM" />
      <el-tab-pane :label="tt('混料物料表')" :name="KIND_MIX" />
    </el-tabs>
    <div v-if="kind === KIND_MIX && choices.length" class="semi">
      <span>{{ tt('混料半成品') }}</span>
      <el-select :model-value="semiId" :placeholder="tt('请选择混料半成品')" :disabled="loading"
                 @update:model-value="choose">
        <el-option v-for="s in choices" :key="s.子件行id" :value="s.子件行id"
                   :label="['#' + s.行序, s.编码, s.名称, s.规格, tt('单件用量') + ' ' + s.单件用量].filter(Boolean).join(' · ')" />
      </el-select>
    </div>
    <div v-if="message" class="notice" :class="{ success: sent }" :role="sent ? 'status' : 'alert'">{{ message }}</div>
    <div v-loading="loading" class="paper">
      <div v-if="html" v-html="html" />
      <el-empty v-else-if="!loading && preview?.提示" :description="tt(preview.提示)" :image-size="64" />
    </div>
    <footer>
      <span v-if="!allowed">{{ tt('无打印权限') }}</span>
      <el-button @click="load()">{{ tt('刷新') }}</el-button>
      <el-button v-if="embedded" @click="$emit('close')">{{ tt('关闭') }}</el-button>
      <el-button type="primary" :icon="Printer" :disabled="!canPrint" :loading="printing" @click="printSheet">
        {{ tt(station ? '发到车间打印' : '打印') }}
      </el-button>
    </footer>
  </section>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount, onDeactivated, onActivated } from 'vue'
import { Printer } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { canDo } from '@core/auth/panelAccess'
import { printInPage } from '@core/panel/printChannel'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg, unwrapStrict } from '@/business/engine'
import { KIND_ASM, KIND_MIX, semiChoices, sheetHtml, woBomStationFeedback } from '@/business/woBomSheet'

const props = defineProps({ row: { type: Object, required: true }, embedded: Boolean, station: Boolean })
defineEmits(['close'])
const user = useUserStore()
const kind = ref(KIND_ASM)
const choices = ref([])
const semiId = ref('')
const preview = ref(null)
const message = ref('')
const sent = ref(false)
const loading = ref(false)
const printing = ref(false)
const order = computed(() => preview.value?.工单 || props.row)
const allowed = computed(() => canDo(user, props.station ? 'MOBILE_WO_BOM_SHEET' : 'WO_BOM_SHEET', 'print'))
const canPrint = computed(() => allowed.value && !loading.value && !printing.value
  && preview.value?.可打印 === true && !!preview.value.预览标识)
const html = computed(() => preview.value?.可打印
  ? sheetHtml(preview.value.纸面, preview.value.明细, { preview: true, t: tt }) : '')

// 所选行、页签或子件变化时，旧预览和仍在途的打印请求同时失效。
let generation = 0
function switchKind(value) {
  kind.value = value
  choices.value = []
  choose('')
}
function choose(id) {
  semiId.value = id
  load()
}
watch(() => props.row, () => switchKind(KIND_ASM), { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { generation++ })
let inactive = false
onDeactivated(() => { generation++; inactive = true })
onActivated(() => {
  if (inactive) { inactive = false; load() }
})

async function load(notice = '') {
  const id = ++generation
  preview.value = null
  sent.value = false
  message.value = notice
  loading.value = true
  const row = props.row
  const params = { orderNo: row.工单号, lineNo: row.工单行号, rowId: row.行id, kind: kind.value, semiId: semiId.value }
  try {
    const data = unwrapStrict(await request.get('/px/woBomSheet/preview', { params, headers: props.station ? { 'X-Mobile-Page': 'MOBILE_WO_BOM_SHEET' } : {} }))
    if (id !== generation) return
    choices.value = semiChoices(data)
    semiId.value = data.半成品?.子件行id || ''
    preview.value = data
  } catch (e) {
    if (id !== generation) return
    message.value = tt(errMsg(e))
    choices.value = []
    semiId.value = ''
  } finally {
    if (id === generation) loading.value = false
  }
}

async function printSheet() {
  if (!canPrint.value) return
  const id = generation
  const row = preview.value.工单
  const token = preview.value.预览标识
  printing.value = true
  sent.value = false
  message.value = ''
  const done = () => { printing.value = false }
  try {
    const data = unwrapStrict(await request.post('/px/woBomSheet/print', {
      目标: props.station ? 'station' : 'local', 工单号: row.工单号, 工单行号: row.工单行号, 行id: row.行id,
      清单类型: kind.value, 子件行id: semiId.value, 预览标识: token,
    }))
    if (id !== generation || !allowed.value) { done(); return }
    if (props.station) {
      const result = woBomStationFeedback(data, tt)
      sent.value = result.ok
      message.value = result.text
      done()
      return
    }
    if (data.预览标识 !== token || !data.纸面 || !data.明细?.length) {
      done()
      await load(tt('物料表已变更，请核对新预览后再打印'))
      return
    }
    const title = tt(data.纸面.标题) + ' ' + row.工单号 + '-' + row.工单行号
    if (!printInPage(title, sheetHtml(data.纸面, data.明细, { t: tt }), { onDone: done })) {
      done()
      message.value = tt('浏览器没有启动打印:请检查弹窗拦截或换一个浏览器')
    }
  } catch (e) {
    done()
    if (id !== generation) return
    if (e.response?.status === 409) {
      semiId.value = ''
      await load(tt(errMsg(e)))
    } else {
      preview.value = null
      message.value = tt(errMsg(e))
    }
  }
}
</script>

<style scoped>
.bom-preview { background: white; padding: 16px; border-radius: 6px; }
.embedded { padding: 0; }
header, footer, .semi { display: flex; align-items: center; gap: 12px; }
header { flex-wrap: wrap; line-height: 1.6; color: var(--el-text-color-regular); }
header strong { font-size: 16px; color: var(--el-text-color-primary); }
header span:last-child { margin-left: auto; }
.semi { margin-bottom: 12px; }
.semi .el-select { flex: 1; min-width: 0; }
.notice { margin-bottom: 12px; color: var(--el-color-danger); }
.notice.success { color: var(--el-color-success); }
.station { padding: 12px; min-width: 0; }
.station header, .station .semi, .station footer { flex-wrap: wrap; }
.paper { min-height: 110px; max-height: 48vh; overflow: auto; background: #f5f7fa; }
footer { justify-content: flex-end; padding-top: 14px; }
footer .el-button { margin: 0; }
footer span { margin-right: auto; color: var(--el-text-color-secondary); }
</style>
