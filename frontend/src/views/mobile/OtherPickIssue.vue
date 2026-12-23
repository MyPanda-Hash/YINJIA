<template>
  <div class="oi">
    <OtherPickBatches v-if="editing" :doc-id="doc.id" :line="editing.line"
      :batch="editing.batch" :previous="staged[editing.line.id]" @save="stage" @cancel="cancelEdit" />
    <div class="oi-request">
      <strong>{{ doc.申请人 }} · {{ doc.部门 }}</strong>
      <span>{{ doc.申请单号 }}</span>
    </div>
    <div v-for="line in pending" :key="line.id" class="oi-line">
      <strong>{{ line.物料名称 || line.物料编码 }}</strong>
      <div class="oi-meta">{{ [line.物料编码, line.规格型号].filter(Boolean).join(' · ') }}</div>
      <div class="oi-amounts">
        <span>{{ tt('申请数量') }} {{ fmtQty(line.申请数量) }}</span>
        <b>{{ tt('待发') }} {{ fmtQty(line.待发数量) }} {{ line.计量单位 }}</b>
      </div>
      <div v-if="staged[line.id]" class="oi-summary">
        <div class="oi-row">
          <strong>{{ tt('本次出库数量') }} {{ fmtQty(staged[line.id].quantity) }} {{ line.计量单位 }}</strong>
          <div>
            <el-button text type="primary" :disabled="locked" @click="edit(line)">{{ tt('修改') }}</el-button>
            <el-button text type="danger" :disabled="locked" @click="delete staged[line.id]">{{ tt('移除') }}</el-button>
          </div>
        </div>
        <div v-for="(part, i) in staged[line.id].parts" :key="i" class="oi-row">
          <span>{{ part.仓库 }} · {{ part.批号 || tt('无批次') }}</span>
          <b>{{ fmtQty(part.数量) }}</b>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import request from '@core/request'
import { unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'
import { fmtQty } from '@/business/mobilePick'
import { createRequest } from './otherPickRequest'
import { issueDraft, issueReceipt, locateIssueLine } from './otherPickIssue'
import OtherPickBatches from './OtherPickBatches.vue'

// 挂载时只接收一张已选申请。批次草稿与直接扫码的清单隔离，退出时一起销毁。
const props = defineProps({ doc: { type: Object, required: true }, saving: Boolean })
const emit = defineEmits(['focus', 'error'])
const user = useUserStore()
const session = user.token
const pending = computed(() => props.doc.明细.filter(l => l.待发数量 > 0))
const staged = ref({})
const editing = ref(null)
const dirty = computed(() => !!editing.value || Object.keys(staged.value).length > 0)
const locked = computed(() => props.saving || !!editing.value)
const draft = computed(() => !editing.value && issueDraft(props.doc, staged.value))
let retry

function edit(line, batch = '') {
  if (locked.value) return
  emit('error', '')
  editing.value = { line, batch }
}

// 首次录入须由页面共用的物料扫码框定位。重扫已加入的物料只修改本次分配，不重复累加。
function locate(raw) {
  if (locked.value) return
  const hit = locateIssueLine(pending.value, raw)
  if (!hit) {
    emit('error', tt('该物料不在本单待发明细中'))
    emit('focus')
    return
  }
  edit(hit.line, hit.batch)
}

function cancelEdit() {
  editing.value = null
  emit('focus')
}

function stage(value) {
  staged.value[editing.value.line.id] = value
  cancelEdit()
}

async function submit() {
  if (!draft.value) throw new Error(tt('请刷新申请并核对本轮数量'))
  if (!session || user.token !== session || localStorage.getItem('mes_token') !== session) {
    throw new Error(tt('登录账号已变化，请重新登录'))
  }
  retry = createRequest(draft.value, retry)
  const result = unwrapStrict(await request.post('/px/otherPick/issue', retry.body))
  const receipt = issueReceipt(props.doc, result)
  if (!receipt) throw new Error(tt('发料结果未确认，请刷新核对'))
  return receipt
}

defineExpose({ locate, submit, editing, dirty, ready: computed(() => !!draft.value) })
</script>

<style scoped>
.oi { margin: 10px 12px; font-size: 14px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.oi-request, .oi-row { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
.oi-request { flex-wrap: wrap; padding: 10px 12px; border-radius: 8px 8px 0 0; background: var(--el-fill-color); }
.oi-request strong { font-size: 16px; }
.oi-request span, .oi-meta { font-size: 13px; color: var(--el-text-color-secondary); }
.oi-line { padding: 12px; background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter); }
.oi-line:last-child { border-radius: 0 0 8px 8px; }
.oi-meta { margin-top: 4px; }
.oi-amounts { display: flex; flex-wrap: wrap; margin-top: 6px; gap: 4px 16px; }
.oi-summary { margin-top: 8px; padding: 0 10px 10px; border-radius: 6px; color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.oi-row { flex-wrap: wrap; }
.oi-row :deep(.el-button) { height: 40px; padding: 0 6px; margin: 0; }
</style>
