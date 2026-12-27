<template>
  <div v-if="docNo || editable" class="spike-record-link no-print" data-html2canvas-ignore>
    <button v-if="docNo" type="button" :title="tt(recordPanelName(panel)) + ' ' + docNo"
            @click.stop="openRecord">{{ docNo }}</button>
    <div v-if="editable">
      <button type="button" :disabled="!choices.length" :title="tt(choices.length ? '关联数据记录表' : '没有查看该面板的权限')"
              @click.stop="beginPick">{{ tt(docNo ? '更换' : '关联数据记录表') }}</button>
      <button v-if="docNo" type="button" @click.stop="apply('', '')">{{ tt('解除关联') }}</button>
    </div>
    <RefPickDialog v-if="pick" :key="pick.panel" :model-value="true" :field="field" mode="header"
                   :load-page="loadRecordPage" skip-audit-filter
                   @confirm="confirm" @update:model-value="v => { if (!v) pick = null }">
      <template #options>
        <div class="spike-record-type">
          <span>{{ tt('记录表') }}</span>
          <el-select :model-value="pick.panel" size="small" style="width:230px" @change="changePanel">
            <el-option v-for="code in choices" :key="code" :value="code" :label="tt(recordPanelName(code))" />
          </el-select>
        </div>
      </template>
    </RefPickDialog>
  </div>
</template>

<script setup>
import { computed, shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { useAppContext, usePanelRuntime } from '@core/panel-runtime'
import { canViewPanel } from '@core/auth/panelAccess.js'
import { docNoOf } from '@core/panel/docFocus.js'
import { recordPanelCodes, recordPanelName } from '@core/sheet/recordBasics.js'
import RefPickDialog from './RefPickDialog.vue'

const props = defineProps({ row: { type: Object, required: true }, editable: Boolean })
const emit = defineEmits(['open-file', 'dirty'])
const { user } = useAppContext()
const engine = usePanelRuntime()

function loadRecordPage({ panelCode, keyword, pageNo, pageSize }) {
  return engine.queryFormDataList({ panelCode, keyword, pageNo, pageSize, reference: true, condition: {} })
}
const panel = computed(() => String(props.row.数据记录面板 || '').trim())
const docNo = computed(() => String(props.row.数据记录单号 || '').trim())
const choices = computed(() => recordPanelCodes.filter(code => canViewPanel(user, code)))
const pick = shallowRef(null)
const field = computed(() => ({
  dataName: '关联数据记录表', refPanel: pick.value.panel, refField: '单据编号', singleRef: true,
  refColumns: ['单据编号', '单据日期', '文档编号', '测试主题', '单据状态'],
}))

function openRecord() {
  if (!recordPanelCodes.includes(panel.value) || !docNo.value) return ElMessage.warning(tt('未找到该单据（可能已作废或没有查看权限）'))
  emit('open-file', { panel: panel.value, docNo: docNo.value })
}

function beginPick() {
  if (!props.editable || !choices.value.length) return
  pick.value = { row: props.row, panel: choices.value.includes(panel.value) ? panel.value : choices.value[0] }
}

// 按面板码重新挂载参照，清空上一个面板的勾选及待返回的查询。
function changePanel(code) {
  if (pick.value && choices.value.includes(code)) pick.value = { ...pick.value, panel: code }
}

function confirm(rows) {
  const target = pick.value
  if (!target || target.row !== props.row || !choices.value.includes(target.panel)) return
  const no = rows?.length === 1 && docNoOf(rows[0])
  if (no) apply(target.panel, no)
}

function apply(code, no) {
  if (!props.editable || (panel.value === code && docNo.value === no)) return
  Object.assign(props.row, { 数据记录面板: code, 数据记录单号: no })
  emit('dirty')
}
watch(() => [props.row, props.editable], () => { pick.value = null })
</script>

<style scoped>
.spike-record-link { display: grid; justify-items: center; gap: 2px; white-space: normal; }
.spike-record-link button {
  padding: 1px 3px;
  border: 0;
  background: transparent;
  color: var(--el-color-primary);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.spike-record-link button:hover { text-decoration: underline; }
.spike-record-link button:disabled { color: var(--el-text-color-secondary); cursor: default; }
.spike-record-type { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
@media print { .spike-record-link { display: none !important; } }
:global(body.approval-printing .spike-record-link) { display: none !important; }
</style>
