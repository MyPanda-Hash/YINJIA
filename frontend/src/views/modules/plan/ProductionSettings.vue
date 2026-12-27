<template>
  <el-button class="settings-button" :icon="Setting" @click="open">{{ tt('生产参数设置') }}</el-button>
  <el-dialog v-model="visible" append-to-body :title="tt('生产参数设置')" width="min(480px, 94vw)"
             :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy">
    <div v-loading="loading" class="settings-body">
      <el-alert v-if="!loading && original === null" type="error" :closable="false" show-icon
                :title="tt('无法读取生产参数，请重新加载。')">
        <el-button link type="primary" @click="open">{{ tt('重新加载参数') }}</el-button>
      </el-alert>
      <template v-if="original !== null">
        <label class="settings-field">
          <strong>{{ tt('允许超产比例') }}</strong>
          <el-input v-model="draft" inputmode="decimal" :disabled="saving" :aria-label="tt('允许超产比例')"
                    style="width: 132px" @keyup.enter="save">
            <template #suffix>%</template>
          </el-input>
        </label>
        <div v-if="percent === null" role="alert" class="settings-error">{{ tt('允许超产比例必须是 0 到 100 之间的数字，最多两位小数') }}</div>
        <div v-else class="settings-example" aria-live="polite">
          {{ tt('首道工序计划 1000 支，累计最多可报 {qty} 支。').replace('{qty}', exampleLimit(percent)) }}
        </div>
        <div>{{ tt('设为 0 时不可超产。后续工序可报数量仍受前道转入量限制。') }}</div>
        <div>{{ tt('混料和组装都可按此比例提前请领。上道已审核报工折合成品数超过排产量时，按折合成品数加上此比例计算请领上限。') }}</div>
        <div>{{ tt('保存后对当前账套所有未结案工单生效。') }}</div>
      </template>
    </div>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">{{ tt('取消') }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="!canSave" @click="save">{{ tt('保存') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { Setting } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import request from '@core/request'
import { exampleLimit, parsePercent, readPercent } from './productionSettings.js'

const endpoint = '/px/scheduleBoard/productionSettings'
const visible = ref(false)
const loading = ref(false)
const saving = ref(false)
const original = ref(null)
const draft = ref('')
const busy = computed(() => loading.value || saving.value)
const percent = computed(() => parsePercent(draft.value))
const canSave = computed(() => !busy.value && original.value !== null && percent.value !== null && percent.value !== original.value)

async function open() {
  if (busy.value) return
  original.value = null
  loading.value = visible.value = true
  try {
    original.value = readPercent(await request.get(endpoint))
    if (original.value !== null) draft.value = String(original.value)
  } catch {
    // 读取失败时显示重试入口，禁止用默认值覆盖现有设置。
    original.value = null
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!canSave.value) return
  saving.value = true
  try {
    const result = await request.post(endpoint, { 允许超产比例: percent.value })
    if (readPercent(result) !== percent.value) throw new Error()
    visible.value = false
    ElMessage.success(tt('生产参数已保存'))
  } catch {
    ElMessage.error(tt('未能确认保存结果，请重新打开生产参数设置核对。'))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.settings-button { margin: 0 0 6px auto; }
.settings-body { min-height: 92px; display: grid; gap: 10px; line-height: 1.6; }
.settings-field { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--el-text-color-primary); }
.settings-example { background: var(--el-color-primary-light-9); color: var(--el-color-primary-dark-2); padding: 10px 12px; border-radius: 6px; }
.settings-error { color: var(--el-color-danger); }
</style>
