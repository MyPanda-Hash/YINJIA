<template>
  <el-dialog :model-value="true" append-to-body align-center width="min(92%, 420px)"
    :title="stop ? tt('结束请领') : tt('恢复请领')"
    :show-close="!saving" :close-on-click-modal="false" :close-on-press-escape="!saving"
    @close="emit('cancel')">
    <div class="pr-confirm">
      <strong>{{ row.工单号 }}<template v-if="!whole"> #{{ row.工单行号 }}</template></strong>
      <div v-if="!whole">{{ row.产品名称 || row.产品编号 || row.物料编码 }}</div>
      <el-checkbox v-if="canStopOrder(row)" v-model="whole" :disabled="saving" size="large">
        {{ tt('整张工单结束请领（另有 {n} 行）').replace('{n}', row.整单可停请行数 - 1) }}
      </el-checkbox>
      <template v-if="stop">
        <p>{{ whole ? tt('整张工单将停止新增组装和混料申请。') : tt('本行将停止新增组装和混料申请。') }}</p>
        <p>{{ tt('无需领料也可确认。已提交的申请仍由仓库发料或结单。') }}</p>
        <p v-if="queued.some(q => inRequestScope(row, q, whole))" class="pr-warning">
          {{ tt('本次范围内尚未提交的请领将从当前页面移除。') }}
        </p>
      </template>
      <p v-else>{{ tt('恢复后，本行可以再次提交组装和混料申请。') }}</p>
      <p v-if="error" role="alert" class="pr-error">{{ error }}</p>
    </div>
    <template #footer>
      <div class="pr-actions">
        <el-button size="large" :disabled="saving" @click="emit('cancel')">{{ tt('取消') }}</el-button>
        <el-button type="primary" size="large" :disabled="!change" :loading="saving" @click="confirm">
          {{ stop ? (whole ? tt('整单结束请领') : tt('本行结束请领')) : tt('恢复请领') }}
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { tt } from '@/i18n'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { canStopOrder, inRequestScope, requestChange, requestStopped } from './pickRequestState'

const props = defineProps({
  row: { type: Object, required: true },
  queued: { type: Array, required: true },
})
const emit = defineEmits(['saved', 'cancel'])
const saving = ref(false)
const error = ref('')
const whole = ref(false)
const stop = computed(() => !requestStopped(props.row))
const change = computed(() => requestChange(props.row, whole.value))

async function confirm() {
  const payload = change.value
  if (!payload || saving.value) return
  saving.value = true
  error.value = ''
  try {
    unwrapStrict(await request.post('/px/mobilePick/create/requestState', payload))
    emit('saved', payload)
  } catch (e) {
    error.value = errMsg(e) || tt('请领状态更新失败')
    saving.value = false
  }
}
</script>

<style scoped>
.pr-confirm { overflow-wrap: anywhere; line-height: 1.6; }
.pr-confirm strong { color: var(--el-text-color-primary); font-size: 16px; }
.pr-confirm p { margin: 8px 0; }
.pr-confirm :deep(.el-checkbox) { white-space: normal; height: auto; min-height: 44px; }
.pr-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.pr-actions :deep(.el-button) { margin: 0; }
.pr-warning { color: var(--el-color-warning-dark-2); }
.pr-error { color: var(--el-color-danger); }
</style>
