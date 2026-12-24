<template>
  <el-button size="small" type="warning" plain :disabled="!eligible" @click="open">
    {{ tt(cancelOnly ? '取消强制结案' : '强制结案') }}
  </el-button>
  <el-dialog v-model="visible" :title="title" width="min(460px, 94vw)" append-to-body
    :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy">
    <template v-if="row">
      <strong>{{ row.工单号 }} #{{ row.工单行号 }} · {{ row.物料编码 }}</strong>
      <p>{{ tt('排产数量') }} {{ row.排产数量 }}　{{ tt('入库数量') }} {{ row.入库数量 }}</p>
      <el-alert :closable="false" type="warning" show-icon
        :title="tt(cancel ? '恢复工单，按实际进度重新计算待办。' : '停止排产和报工，移出欠产提醒。不会补记入库或生成补工单。')" />
      <p v-if="cancel">{{ row.强制结案人 }} · {{ row.强制结案时间 }} · {{ row.强制结案原因 }}</p>
      <div v-else class="reasons">
        <el-button v-for="label in reasons" :key="label" size="small" @click="reason = tt(label)">{{ tt(label) }}</el-button>
      </div>
      <el-input v-model="reason" type="textarea" maxlength="200" show-word-limit :placeholder="tt('请填写操作原因（必填）')" />
    </template>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">{{ tt('取消') }}</el-button>
      <el-button type="warning" :loading="busy" :disabled="!reason.trim()" @click="submit">{{ title }}</el-button>
    </template>
  </el-dialog>
</template>
<script setup>
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import request from '@core/request'
const props = defineProps({ rows: { type: Array, required: true }, cancelOnly: Boolean })
const emit = defineEmits(['done'])
const reasons = ['现场已完工', '余量不再生产', '历史工单清理']
const selected = computed(() => props.rows.length === 1 ? props.rows[0] : null)
const eligible = computed(() => selected.value && (props.cancelOnly
  ? !!selected.value.强制结案原因
  : selected.value.结案 !== 'Y' && !selected.value.强制结案原因))
const row = ref(null)
const visible = ref(false)
const busy = ref(false)
const reason = ref('')
const cancel = computed(() => !!row.value?.强制结案原因)
const title = computed(() => tt(cancel.value ? '确认取消强制结案' : '确认强制结案'))
function open() {
  if (!eligible.value) return
  // 确认时只允许撤销打开弹窗时看到的那次结案。
  row.value = { ...selected.value }
  reason.value = ''
  visible.value = true
}
async function submit() {
  if (!reason.value.trim() || busy.value) return
  busy.value = true
  try {
    const { 行id, 工单号, 强制结案记录id } = row.value
    if (cancel.value && !强制结案记录id) throw new Error(tt('强制结案记录已变化，请刷新后核对'))
    const res = await request.post('/px/workOrderList/forceClose', {
      行id, 工单号, 取消: cancel.value, 原因: reason.value.trim(),
      ...(cancel.value ? { 强制结案记录id } : {}),
    })
    if (res.code !== 200) throw new Error(res.message || tt('操作失败'))
    visible.value = false
    ElMessage.success(tt('操作成功'))
    emit('done')
  } catch (e) {
    ElMessage.error(tt(e?.response?.data?.message || e.message || '操作失败'))
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
.reasons { margin: 14px 0 8px; display: flex; flex-wrap: wrap; gap: 6px; }
.reasons .el-button { margin: 0; }
</style>
