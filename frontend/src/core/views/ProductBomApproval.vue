<template>
  <details ref="disclosure" class="prod-bom-approval" @click.stop>
    <summary>
      <span>{{ tt('规格与BOM') }}</span>
      <span class="bom-state" :data-state="state" aria-live="polite">{{ stateLabel }}</span>
    </summary>
    <div class="bom-detail">
      <template v-if="state === 'APPROVED'">
        <strong>{{ status.operator }}</strong>
        <div>{{ status.time }}</div>
        <div v-if="allowed && status.canRevoke === false">{{ tt('仅原审批人或管理员可弃审规格与BOM') }}</div>
      </template>
      <div v-else-if="state === 'DIRTY'">{{ tt('请先保存规格与BOM') }}</div>
      <div v-else-if="state === 'EMPTY'">{{ tt('请先填写并保存规格与BOM') }}</div>
      <div v-else-if="state === 'STALE'">{{ tt('规格与BOM已变化，请刷新后核对') }}</div>
      <div v-else-if="state === 'CHANGED'">{{ tt('规格与BOM已变更，需重新审批') }}</div>
      <div v-else-if="state === 'ERROR'">
        {{ tt('规格与BOM审批状态读取失败') }}
        <el-button link type="primary" @click="load">{{ tt('重试') }}</el-button>
      </div>
      <div v-if="state === 'PENDING' || canApprove || canRevoke">{{ tt('仅涉及第2、3节，不影响整单审批。') }}</div>
      <el-button v-if="canApprove" type="primary" plain
        data-action="approve-product-bom" :loading="busy" @click="decide('approve')">
        {{ tt('规格与BOM审批') }}
      </el-button>
      <el-button v-else-if="canRevoke" type="warning" plain
        data-action="revoke-product-bom" :loading="busy" @click="decide('revoke')">
        {{ tt('规格与BOM弃审') }}
      </el-button>
    </div>
  </details>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import request from '../request'
import { canApproveProductBom, canRevokeProductBom, productBomSheet } from './productBomApproval.js'

const props = defineProps({
  head: { type: Object, required: true },
  docNo: String,
  allowed: Boolean,
  dirty: Boolean,
})
const busy = ref(false)
const disclosure = ref(null)
const status = ref(null)
const checked = ref('')
const snapshot = () => productBomSheet(props.docNo, props.head)
const state = computed(() => {
  if (!props.docNo || checked.value !== JSON.stringify(snapshot())) return 'DIRTY'
  return status.value?.state || 'LOADING'
})
const stateLabel = computed(() => {
  switch (state.value) {
    case 'PENDING': return tt('待审批')
    case 'APPROVED': return tt('已审批')
    case 'CHANGED': return tt('需重审')
    case 'DIRTY': return tt('未保存')
    case 'EMPTY': return tt('待填写')
    case 'STALE': return tt('需刷新')
    case 'ERROR': return tt('加载失败')
    default: return tt('加载中…')
  }
})
const canApprove = computed(() => canApproveProductBom(props.allowed, state.value))
const canRevoke = computed(() => canRevokeProductBom(props.allowed, state.value, status.value))
let generation = 0

async function send(action, body) {
  const res = await request.post('/px/productBomApproval/' + action, body)
  if (res?.code !== 200 || !res.data?.state) throw new Error(res?.message)
  return res.data
}

async function load() {
  const ticket = ++generation
  status.value = null
  if (!props.docNo) return
  const sheet = snapshot()
  checked.value = JSON.stringify(sheet)
  try {
    const result = await send('status', sheet)
    if (ticket === generation) status.value = result
  } catch {
    if (ticket === generation) status.value = { state: 'ERROR' }
  }
}

// 翻单、保存和刷新时回读。编辑时只比对这两节，避免改备注遮掉原确认或逐字向后台发送。
watch(() => props.head, load, { immediate: true })
watch(() => props.dirty, dirty => { if (!dirty) load() })
onBeforeUnmount(() => { generation++ })

async function decide(action) {
  const revoke = action === 'revoke'
  const permitted = revoke ? canRevoke : canApprove
  if (busy.value || !permitted.value) return
  const ticket = generation
  const sheet = snapshot()
  const approvalId = status.value.approvalId
  busy.value = true
  try {
    const message = revoke
      ? tt('确认撤销 {no} 的规格与BOM审批？弃审后需重新审批，整单审批进度不变。')
      : tt('确认 {no} 的规格与尺寸及全部 {count} 行BOM？此操作不改变整单审批进度。')
    const ok = await ElMessageBox.confirm(
      message.replace('{no}', sheet.docNo).replace('{count}', String(sheet.items.length)),
      revoke ? tt('规格与BOM弃审') : tt('规格与BOM审批'),
      { confirmButtonText: revoke ? tt('确认弃审') : tt('确认'), cancelButtonText: tt('取消') },
    ).catch(() => false)
    if (!ok || ticket !== generation) return
    if (!permitted.value || JSON.stringify(snapshot()) !== checked.value || status.value.approvalId !== approvalId) {
      ElMessage.warning(tt('规格与BOM已变化，请刷新后核对'))
      return
    }
    const result = await send(action, revoke ? { sheet, approvalId } : sheet)
    if (ticket === generation) {
      status.value = result
      disclosure.value.open = false
      disclosure.value.querySelector('summary').focus({ preventScroll: true })
      ElMessage.success(revoke ? tt('规格与BOM已弃审') : tt('规格与BOM已审批') + ' · ' + result.operator)
    }
  } catch (e) {
    if (ticket !== generation) return
    ElMessage.error(tt(e?.response?.data?.message || e?.message || (revoke ? '弃审失败' : '审批失败')))
    await load()
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.prod-bom-approval {
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color-lighter);
  border-radius: 6px;
  overflow-wrap: anywhere;
}
summary {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 32px;
  padding: 5px 9px;
  font-size: 13px;
  color: var(--el-text-color-primary);
  overflow-wrap: break-word;
  list-style: none;
  border-radius: inherit;
  cursor: pointer;
}
summary::-webkit-details-marker { display: none; }
summary:hover { background: var(--el-fill-color); }
summary:focus-visible { outline: 2px solid var(--el-color-primary); }
summary::after {
  content: '';
  flex: none;
  width: 6px;
  height: 6px;
  border: solid var(--el-text-color-secondary);
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(-45deg);
}
details[open] summary::after { transform: rotate(45deg); }
.bom-state { margin-left: auto; text-align: right; font-size: 12px; color: var(--el-text-color-regular); }
.bom-state[data-state="APPROVED"] { color: #087566; }
.bom-state:is([data-state="PENDING"], [data-state="CHANGED"]) { color: #975606; }
.bom-state:is([data-state="ERROR"], [data-state="STALE"]) { color: var(--el-color-danger); }
.bom-detail { padding: 0 8px 8px; }
.prod-bom-approval .el-button:not(.is-link) { width: 100%; height: auto; min-height: 30px; margin-top: 6px; padding: 5px; font-size: 13px; white-space: normal; }
.prod-bom-approval :deep(.el-button span) { line-height: 1.35; }
@media print {
  .prod-bom-approval { display: none !important; }
}
</style>
