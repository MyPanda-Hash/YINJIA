<template>
  <div class="prod-bom-approval" aria-live="polite">
    <el-button v-if="allowed && state !== 'APPROVED'" type="primary" plain
      data-action="approve-product-bom" :disabled="!canApprove" :loading="busy" @click="decide('approve')">
      {{ tt('规格与BOM审批') }}
    </el-button>
    <template v-if="state === 'APPROVED'">
      <strong>{{ tt('规格与BOM已审批') }}</strong>
      <div>{{ status.operator }}</div>
      <div>{{ status.time }}</div>
      <el-button v-if="canRevoke" type="warning" plain data-action="revoke-product-bom"
        :loading="busy" @click="decide('revoke')">
        {{ tt('规格与BOM弃审') }}
      </el-button>
      <div v-else-if="allowed && status.canRevoke === false">{{ tt('仅原审批人或管理员可弃审规格与BOM') }}</div>
    </template>
    <div v-else-if="state === 'DIRTY'">{{ tt('请先保存规格与BOM') }}</div>
    <div v-else-if="state === 'EMPTY'">{{ tt('请先填写并保存规格与BOM') }}</div>
    <div v-else-if="state === 'STALE'">{{ tt('规格与BOM已变化，请刷新后核对') }}</div>
    <div v-else-if="state === 'CHANGED'">{{ tt('规格与BOM已变更，需重新审批') }}</div>
    <div v-else-if="state === 'ERROR'">
      {{ tt('规格与BOM审批状态读取失败') }}
      <el-button link type="primary" @click="load">{{ tt('重试') }}</el-button>
    </div>
    <div v-else-if="!allowed && state === 'PENDING'">{{ tt('规格与BOM待审批') }}</div>
  </div>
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
const status = ref(null)
const checked = ref('')
const snapshot = () => productBomSheet(props.docNo, props.head)
const state = computed(() => {
  if (!props.docNo || checked.value !== JSON.stringify(snapshot())) return 'DIRTY'
  return status.value?.state || 'LOADING'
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
.prod-bom-approval { font-size: 12px; line-height: 1.6; color: #475569; text-align: center; overflow-wrap: anywhere; }
.prod-bom-approval strong { color: #087566; }
.prod-bom-approval [data-action="revoke-product-bom"] { margin-top: 6px; }
.prod-bom-approval .el-button:not(.is-link) { width: 100%; height: auto; min-height: 32px; padding: 6px; font-size: 13px; white-space: normal; }
.prod-bom-approval :deep(.el-button span) { line-height: 1.35; }
@media print {
  .prod-bom-approval { display: none !important; }
}
</style>
