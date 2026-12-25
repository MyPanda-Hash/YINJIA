<!-- 其他领料申请。只接收物料码，不加载工单列表或仓库库存。 -->
<template>
  <div class="op-page">
    <div class="op-top">
      <strong>{{ tt('其他领料申请') }}</strong>
      <el-button v-if="canQuery" :loading="form?.loading" :disabled="form?.locked" @click="form?.refresh()">
        {{ tt('刷新') }}
      </el-button>
    </div>
    <OtherPickRequest v-if="canQuery" ref="form" :key="JSON.stringify([user.factory?.code, user.account])"
      :active="active" :editable="editable" :camera="camera" @scan="scan" />
    <p v-else class="op-denied" role="alert">{{ tt('没有查询其他领料申请的权限') }}</p>
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import { canDo } from '@core/auth/panelAccess'
import { hasNativeScan } from '@/business/nativeScan'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'
import OtherPickRequest from './OtherPickRequest.vue'

const user = useUserStore()
const form = ref(null)
const active = ref(false)
const panel = 'MOBILE_OTHER_PICK_CREATE'
const canQuery = computed(() => canDo(user, panel, 'view') && canDo(user, panel, 'query'))
const editable = computed(() => canQuery.value && canDo(user, panel, 'create'))
const camera = hasNativeScan() || (typeof window !== 'undefined' && typeof window.YjNative?.scanMulti === 'function')

function scan() {
  if (!active.value || !editable.value || form.value?.locked) return
  try {
    if (typeof window.YjNative.scanMulti === 'function') window.YjNative.scanMulti()
    else window.YjNative.scan()
  } catch {
    form.value?.scanError(tt('调不起相机,请改用输入框扫码枪或手工输入'))
  }
}

function receive(codes) {
  if (active.value && editable.value && codes?.length) form.value?.addCodes(codes)
}

function receiveOne(code, ok) {
  if (ok && code) receive([code])
}

// keep-alive 恢复时从其他扫码页面接回相机。离开时不能清掉新页面的回调。
function activate() {
  active.value = true
  window.__yjScanResult = receiveOne
  window.__yjScanResultMulti = receive
}

function deactivate() {
  active.value = false
  if (window.__yjScanResult === receiveOne) delete window.__yjScanResult
  if (window.__yjScanResultMulti === receive) delete window.__yjScanResultMulti
}

onMounted(activate)
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<style scoped>
.op-page {
  width: min(100%, 760px); margin: 0 auto; padding-bottom: 16px;
  min-height: calc(100vh - 130px); background: var(--el-bg-color-page);
}
.op-top {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  position: sticky; top: 0; z-index: 10; padding: 6px 12px;
  font-size: 16px; background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter);
}
.op-top :deep(.el-button) { min-height: 40px; }
.op-denied { margin: 12px; color: var(--el-text-color-regular); }
</style>
