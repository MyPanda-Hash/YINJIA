import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { useAppContext, usePanelRuntime } from '../panel-runtime.js'
import { approvalError, approvalIdentity, approvalTarget, canWithdrawApproval, isCurrentApproval } from '../panel/approvalAction.js'

/** 纸面、普通单据和独立表单共用，撤回只送单号和审批版本，不隐式保存页面内容。 */
export function useApprovalWithdrawal(panel, getDoc, refresh) {
  const engine = usePanelRuntime()
  const { user } = useAppContext()
  const busy = ref(false)
  const visible = computed(() => canWithdrawApproval(user, panel.value, getDoc()))
  async function withdraw() {
    if (busy.value || !visible.value) return
    const target = approvalTarget(panel.value, getDoc())
    busy.value = true
    try {
      const confirmed = await ElMessageBox.confirm(
        tt('确认撤回单据 {no} 的审批申请？撤回后可修改，修改后需重新送审。').replace('{no}', target.no),
        tt('撤回审批'),
        { type: 'warning', confirmButtonText: tt('确认撤回'), cancelButtonText: tt('取消') },
      ).catch(() => false)
      if (!confirmed) return
      const formData = approvalIdentity(target, panel.value, getDoc())
      if (!visible.value) return ElMessage.warning(tt('单据状态已变化，请刷新后重试'))
      try {
        await engine.callButton({ panelCode: target.panel, buttonName: '撤回审批', formData, buttonParam: {} })
        ElMessage.success(tt('已撤回审批，可继续修改单据'))
      } catch (e) {
        ElMessage.error(approvalError(engine.errMsg(e), tt) || tt('撤回失败'))
      }
      // 审批人抢先处理时也回读。切单、另一个窗口已重载时，不覆盖新的页面。
      if (isCurrentApproval(target, panel.value, getDoc())) await refresh(target.no)
    } catch (e) {
      ElMessage.error(approvalError(engine.errMsg(e), tt) || tt('加载失败'))
    } finally {
      busy.value = false
    }
  }
  return { visible, busy, withdraw }
}
