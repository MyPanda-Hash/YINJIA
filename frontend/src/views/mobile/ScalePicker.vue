<template>
  <button type="button" class="scale-picker" :disabled="disabled || saving" @click="open">
    <span>{{ selected ? selected.name + ' · ' + selected.code : tt('选择电子秤') }}</span>
    <span aria-hidden="true">▾</span>
  </button>
  <el-drawer v-model="visible" direction="btt" size="auto" append-to-body
             :title="tt('选择电子秤')" :close-on-click-modal="!saving" :close-on-press-escape="!saving"
             :show-close="!saving">
    <section class="scale-options">
      <div class="scale-tip">
        <span>{{ tt('下次将自动使用你选择的电子秤') }}</span>
        <el-button text type="primary" :loading="loading" :disabled="saving" @click="load(false)">{{ tt('刷新') }}</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="!loading && !devices.length">{{ tt('暂无可用电子秤') }}</p>
      <button v-for="d in devices" :key="d.code" type="button" class="scale-option"
              :aria-pressed="d.code === draft" :disabled="saving || loading" @click="draft = d.code">
        <span><b>{{ d.name }}</b><small>{{ d.code }}</small></span>
        <span :class="{ online: d.online }">{{ d.online ? tt('在线') : tt('离线') }}
          <small>{{ d.online && d.kg != null ? d.kg + ' kg' : '—' }}</small>
        </span>
        <b aria-hidden="true">{{ d.code === draft ? '✓' : '○' }}</b>
      </button>
    </section>
    <template #footer>
      <el-button type="primary" size="large" class="scale-confirm" :loading="saving"
                 :disabled="loading || disabled || !draft" @click="confirm">{{ tt('确认选择') }}</el-button>
    </template>
  </el-drawer>
</template>

<script setup>
import { ref, watch, onMounted, onActivated, onDeactivated, onBeforeUnmount } from 'vue'
import request from '@core/request'
import { useUserStore } from '@/stores/user'
import { tt } from '@/i18n'

defineProps({ disabled: Boolean })
const emit = defineEmits(['select'])
const user = useUserStore()
const devices = ref([])
const selected = ref(null)
const draft = ref('')
const visible = ref(false)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
let generation = 0
let active = false

function apply(device) {
  selected.value = device
  emit('select', device?.code || '')
}

async function load(restore) {
  const id = ++generation
  loading.value = true
  error.value = ''
  devices.value = []
  draft.value = ''
  try {
    const res = await request.get('/dc/scale/choices', { timeout: 8000 })
    if (generation !== id) return
    if (res?.code !== 200 || !Array.isArray(res.data?.devices)) throw Error()
    devices.value = res.data.devices
    const saved = devices.value.find(d => d.code === res.data.selected)
    draft.value = saved?.code || ''
    if (restore || selected.value?.code !== saved?.code) apply(saved)
    if (!saved) visible.value = true
  } catch {
    if (generation !== id) return
    error.value = tt('电子秤列表加载失败，请刷新')
    visible.value = true
  } finally {
    if (generation === id) loading.value = false
  }
}

function open() {
  visible.value = true
  load(false)
}

async function confirm() {
  const device = devices.value.find(d => d.code === draft.value)
  if (!device || saving.value) return
  const id = ++generation
  saving.value = true
  error.value = ''
  apply(null)
  try {
    const res = await request.post('/dc/scale/choice', { deviceCode: device.code }, { timeout: 8000 })
    if (generation !== id) return
    if (res?.code !== 200 || res.data !== device.code) throw Error()
    apply(device)
    visible.value = false
  } catch {
    if (generation === id) error.value = tt('未能确认选秤结果，请刷新后重试')
  } finally {
    if (generation === id) saving.value = false
  }
}

function reset() {
  generation++
  visible.value = saving.value = loading.value = false
  apply(null)
  if (active) load(true)
}
function activate() {
  if (active) return
  active = true
  reset()
}
function leave() {
  active = false
  reset()
}
watch([() => user.account, () => user.userInfo?.factory || user.factory?.code], reset, { flush: 'sync' })
onMounted(activate)
onActivated(activate)
onDeactivated(leave)
onBeforeUnmount(leave)
</script>

<style scoped>
.scale-picker, .scale-option {
  display: flex; align-items: center; gap: 10px; font: inherit; text-align: left;
  background: var(--el-bg-color); border: 1px solid var(--el-border-color); border-radius: 8px;
  color: var(--el-text-color-primary); cursor: pointer; overflow-wrap: anywhere;
}
.scale-picker { max-width: 100%; min-height: 38px; padding: 6px 10px; color: var(--el-color-primary); font-weight: 600; }
.scale-options { max-height: 55vh; overflow: auto; }
.scale-tip { display: flex; align-items: center; justify-content: space-between; color: var(--el-text-color-secondary); font-size: 13px; }
.scale-option { width: 100%; margin-top: 10px; padding: 12px; }
.scale-option > span:first-child { flex: 1; }
.scale-option > span:nth-child(2) { text-align: right; }
.scale-option[aria-pressed=true] { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.scale-option small { display: block; margin-top: 4px; color: var(--el-text-color-secondary); }
.online { color: var(--el-color-success); }
.scale-confirm { width: 100%; margin-bottom: env(safe-area-inset-bottom); }
</style>
