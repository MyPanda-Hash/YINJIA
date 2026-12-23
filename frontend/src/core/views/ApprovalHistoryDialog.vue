<!-- ApprovalHistoryDialog.vue — 审批情况：展示单据的审批流记录（提交/通过/驳回 全留痕） -->
<template>
  <el-dialog :model-value="modelValue" :title="tt('审批情况')" width="min(840px, 96vw)" append-to-body @update:model-value="close">
    <el-table :data="records" size="small" border v-loading="loading">
      <el-table-column :label="tt('序号')" width="55" align="center">
        <template #default="{ $index }">{{ $index + 1 }}</template>
      </el-table-column>
      <el-table-column :label="tt('节点')" prop="nodeNo" width="60" align="center" />
      <el-table-column :label="tt('动作')" width="150">
        <template #default="{ row }">
          <el-tag class="approval-action" size="small" :type="tagType(row)">{{ actionLabel(row) }}</el-tag>
          <!-- 2026-10-28「本人自审」:编制人=审批人的通过必须一眼可辨,不能与正常他人审批长得一样 -->
          <el-tag v-if="row.selfAudit" size="small" type="warning" style="margin-left:4px">{{ tt('自审') }}</el-tag>
        </template>
      </el-table-column>
      <!-- 2026-12-12 用户报障「填写人是李梓维，为什么显示 lily」：operator 是**登录账号**，
           这里显示「姓名（账号）」；取不到姓名就退回账号本身（历史迁移账号可能已不在 yj_user）。 -->
      <el-table-column :label="tt('操作人')" width="170">
        <template #default="{ row }">
          <span class="op-name">{{ operatorText(row) }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="tt('结果')" width="100">
        <template #default="{ row }">{{ resultLabel(row) }}</template>
      </el-table-column>
      <el-table-column :label="tt('意见')" prop="opinion" show-overflow-tooltip />
      <el-table-column :label="tt('时间')" prop="createTime" width="165" />
    </el-table>
    <div v-if="!loading && !records.length" class="empty">{{ tt('暂无审批记录') }}</div>
    <template #footer>
      <el-button @click="close">{{ tt('关闭') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import request from '../request'
import { tt } from '@/i18n'

const props = defineProps({
  modelValue: Boolean,
  panelCode: String,
  formNo: String,
})
const emit = defineEmits(['update:modelValue'])

/** 操作人显示：姓名（账号）；姓名缺失时只显示账号，账号也为空显示「-」。 */
function operatorText(row) {
  const acc = String(row?.operator || '').trim()
  const name = String(row?.operatorName || '').trim()
  if (!acc && !name) return '-'
  if (!name) return acc
  if (!acc) return name
  return name + '（' + acc + '）'
}

const records = ref([])
const loading = ref(false)

function close() {
  emit('update:modelValue', false)
}

// 动作/结果 → 显示文案。AUDIT = **直接审核**(2026-10-17 起后端 audit() 也写 yj_form_approval;
// 此前只有 提交/通过/驳回/弃审 四种,直审的单据在「审批情况」里看不到审核记录)。
// 走 tt():词条都在 locales 里(审核/弃审/提交审批/审批通过/审批驳回…),切英文即英文。
function actionLabel(r) {
  return {
    SUBMIT: tt('提交审批'), APPROVE: tt('审批通过'), REJECT: tt('审批驳回'),
    AUDIT: tt('审核'), UNAUDIT: tt('弃审'), WITHDRAW: tt('撤回审批'),
    BOM_APPROVE: tt('规格与BOM审批'), BOM_REVOKE: tt('规格与BOM弃审'), BOM_EXPIRE: tt('规格与BOM变更'),
  }[r.action] || r.action || '-'
}
function resultLabel(r) {
  // 弃审行的 result 后端写的是 PENDING(「这张单回到未通过」的旧口径),直接映射会显示「审批中」,
  // 与动作「弃审」自相矛盾 —— 这里按动作纠偏(2026-10-17,直审留痕同批)。
  if (r.action === 'UNAUDIT' || r.action === 'BOM_REVOKE') return tt('已弃审')
  if (r.action === 'BOM_EXPIRE') return tt('需重新审批')
  return { PENDING: tt('审批中'), APPROVED: tt('已通过'), REJECTED: tt('已驳回'), WITHDRAWN: tt('已撤回') }[r.result] || r.result || '-'
}
function tagType(r) {
  if (r.action === 'BOM_APPROVE') return 'success'
  if (r.action === 'BOM_EXPIRE' || r.action === 'BOM_REVOKE') return 'warning'
  return { SUBMIT: 'info', APPROVE: 'success', REJECT: 'danger', AUDIT: 'success', UNAUDIT: 'warning', WITHDRAW: 'warning' }[r.action] || 'info'
}

watch(
  () => props.modelValue,
  async (v) => {
    if (v && props.panelCode && props.formNo) {
      loading.value = true
      records.value = []
      try {
        const res = await request.get('/px/getApprovalHistory', { params: { panelCode: props.panelCode, code: props.formNo } })
        records.value = Array.isArray(res) ? res : res?.data || []
      } catch (e) {
        records.value = []
      } finally {
        loading.value = false
      }
    }
  }
)
</script>

<style scoped>
.approval-action {
  max-width: 100%;
  height: auto;
  min-height: 20px;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
}
.empty {
  text-align: center;
  color: #999;
  padding: 20px 0;
  font-size: 13px;
}
</style>
