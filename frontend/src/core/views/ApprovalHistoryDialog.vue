<!-- 共用单据历史弹窗。两种记录各自查询，不用当前单据状态推断历史结果。 -->
<template>
  <el-dialog :model-value="modelValue" :title="title" width="min(1020px, 96vw)" append-to-body @update:model-value="close">
    <el-alert v-if="error" type="error" :closable="false" :title="error.message || tt('查询失败')" />
    <el-table v-else ref="table" :key="page + '-' + size" :data="records" size="small" border v-loading="loading"
      max-height="58vh" :empty-text="loading ? tt('加载中…') : modifications ? tt('暂无修改记录') : tt('暂无审批记录')"
      :row-class-name="({ row }) => row.snapshot ? '' : 'simple-action'">
      <el-table-column v-if="records.some(r => r.snapshot)" type="expand" width="36">
        <template #default="{ row }">
          <HistoryChanges v-if="row.snapshot" :record="row" :archive="archive" />
        </template>
      </el-table-column>
      <el-table-column :label="tt('序号')" width="54" align="center">
        <template #default="{ $index }">{{ (page - 1) * size + $index + 1 }}</template>
      </el-table-column>
      <el-table-column :label="tt('时间')" prop="createTime" width="164" />
      <el-table-column v-if="!modifications" :label="tt('节点')" prop="nodeNo" width="62" align="center" />
      <el-table-column :label="tt('操作人')" min-width="150">
        <template #default="{ row }">
          <span class="op-name">{{ operatorText(row) }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="tt('动作')" min-width="146">
        <template #default="{ row }">
          <el-tag class="approval-action" size="small" :type="tagType(row)">{{ actionLabel(row) }}</el-tag>
          <el-tag v-if="row.selfAudit" size="small" type="warning" style="margin-left:4px">{{ tt('自审') }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column :label="tt('结果')" min-width="102">
        <template #default="{ row }"><span :class="{ failed: row.result === 'FAILED' }">{{ resultLabel(row) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('详情')" min-width="190">
        <template #default="{ row }">
          <template v-if="row.snapshot">
            <el-button link type="primary" @click="table.toggleRowExpansion(row)">{{ tt('修改详情') }}</el-button>
            <span v-if="row.reason">{{ row.reason }}</span>
          </template>
          <span v-else :class="{ failed: row.result === 'FAILED' }">{{ historyOpinion(row, tt) }}</span>
        </template>
      </el-table-column>
    </el-table>
    <template #footer>
      <div class="history-footer">
        <el-pagination v-if="!error" size="small" background layout="total, sizes, prev, pager, next"
          :pager-count="5" :current-page="page" :page-size="size" :page-sizes="[10, 20, 50]" :total="total"
          :disabled="loading" @update:current-page="load" @update:page-size="load(1, $event)" />
        <el-button v-else @click="load()">{{ tt('重试') }}</el-button>
        <el-button @click="close">{{ tt('关闭') }}</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import request from '../request'
import { usePanelRuntime } from '../panel-runtime'
import { tt } from '@/i18n'
import { historyOpinion, useHistoryPage } from './historyPage.js'
import HistoryChanges from './HistoryChanges.vue'

const props = defineProps({
  modelValue: Boolean,
  panelCode: String,
  formNo: String,
  modifications: Boolean,
  archive: Boolean,
})
const emit = defineEmits(['update:modelValue'])

/** 操作人显示：姓名（账号）；姓名缺失时只显示账号，账号也为空显示「-」。 */
function operatorText(row) {
  const field = row.rearchiveBy ? 'rearchiveBy' : row.approveBy ? 'approveBy' : 'applyBy'
  const acc = String((row.snapshot ? row[field] : row.operator) || '').trim()
  const name = String((row.snapshot ? row[field + 'Name'] : row.operatorName) || '').trim()
  if (!acc && !name) return '-'
  if (!name) return acc
  if (!acc) return name
  return name + '（' + acc + '）'
}

const engine = usePanelRuntime()
const table = ref(null)
const { records, page, size, total, loading, error, subject, load } = useHistoryPage(props, (buttonParam) => {
  const panelCode = props.panelCode
  if (props.modifications) {
    return engine.callButton({ panelCode, buttonName: '修改记录', formData: { 编号: props.formNo }, buttonParam })
  }
  return request.get('/px/getApprovalHistory', { params: { panelCode, code: props.formNo, ...buttonParam } })
})
const title = computed(() => (props.modifications ? tt('修改记录') : tt('审批情况'))
  + (subject.value ? ' · ' + (props.archive ? tt(subject.value) : subject.value) : ''))
function close() {
  emit('update:modelValue', false)
}

// 动作/结果 → 显示文案。AUDIT = **直接审核**(2026-10-17 起后端 audit() 也写 yj_form_approval;
// 此前只有 提交/通过/驳回/弃审 四种,直审的单据在「审批情况」里看不到审核记录)。
// 走 tt():词条都在 locales 里(审核/弃审/提交审批/审批通过/审批驳回…),切英文即英文。
function actionLabel(r) {
  if (r.snapshot) return props.archive ? tt('保存') : tt('修改单据')
  return {
    SUBMIT: tt('提交审批'), APPROVE: tt('审批通过'), REJECT: tt('审批驳回'),
    AUDIT: tt('审核'), UNAUDIT: tt('弃审'), WITHDRAW: tt('撤回审批'),
    BOM_APPROVE: tt('规格与BOM审批'), BOM_REVOKE: tt('规格与BOM弃审'), BOM_EXPIRE: tt('规格与BOM变更'),
    DELETE_APPROVE: tt('删除审批通过'), DELETE_REJECT: tt('删除审批驳回'),
    MODIFY_APPROVE: tt('修改审批通过'), MODIFY_REJECT: tt('修改审批驳回'),
    APPROVE_L1: tt('一级审批通过'),
    SIGNOFF_SUBMIT: tt('提交会签'), SIGNOFF: tt('会签'), SIGNOFF_REJECT: tt('会签驳回'), SIGNOFF_WITHDRAW: tt('撤回会签'),
    TERM_L1_APPROVE: tt('终止一级审批通过'), TERM_L1_REJECT: tt('终止一级审批驳回'),
    TERM_L2_APPROVE: tt('终止二级审批通过'), TERM_L2_REJECT: tt('终止二级审批驳回'),
  }[r.action] || tt(r.action) || '-'
}
function resultLabel(r) {
  if (r.result === 'FAILED') return tt('操作失败')
  if (r.snapshot) return props.archive ? tt('已保存') : r.rearchiveAt ? tt('已归档') : tt('未归档')
  if (r.result === 'SUCCESS') return tt('操作成功')
  if (r.result === 'CANCELED') return tt('已取消')
  if (r.result === 'L1_PASSED') return tt('已通过')
  if (r.action === 'MODIFY_APPROVE') return tt('已通过')
  if (r.action === 'MODIFY_REJECT') return tt('已驳回')
  // 弃审行的 result 后端写的是 PENDING(「这张单回到未通过」的旧口径),直接映射会显示「审批中」,
  // 与动作「弃审」自相矛盾 —— 这里按动作纠偏(2026-10-17,直审留痕同批)。
  if (r.action === 'UNAUDIT' || r.action === 'BOM_REVOKE') return tt('已弃审')
  if (r.action === 'BOM_EXPIRE') return tt('需重新审批')
  return { PENDING: tt('审批中'), APPROVED: tt('已通过'), REJECTED: tt('已驳回'), WITHDRAWN: tt('已撤回') }[r.result] || r.result || '-'
}
function tagType(r) {
  if (r.result === 'FAILED') return 'danger'
  if (r.action === 'BOM_APPROVE') return 'success'
  if (r.action === 'BOM_EXPIRE' || r.action === 'BOM_REVOKE') return 'warning'
  return { SUBMIT: 'info', APPROVE: 'success', REJECT: 'danger', AUDIT: 'success', UNAUDIT: 'warning', WITHDRAW: 'warning' }[r.action] || 'info'
}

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
.failed { color: var(--el-color-danger); }
:deep(.simple-action .el-table__expand-icon) { visibility: hidden; }
:deep(.cell) { overflow-wrap: anywhere; white-space: pre-wrap; }
.history-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}
.history-footer .el-pagination { max-width: 100%; overflow-x: auto; }
</style>
