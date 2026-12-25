import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { unwrapStrict } from '../panel-engine.js'
import { sampleStockActions, sampleStockReady } from './sampleStock.js'

export function useSampleStock({ user, engine, router, panel, no, status, dirty, isFrontPage, targetDirty }) {
  const actions = computed(() => sampleStockActions(user, panel.value))
  const busy = ref(false)
  const ready = computed(() => sampleStockReady(no.value, status.value, dirty.value))

  async function generate(action) {
    const source = no.value
    const current = () => isFrontPage() && source === no.value && ready.value && actions.value.includes(action)
    if (busy.value || !current()) return
    busy.value = true
    try {
      const ok = await ElMessageBox.confirm(
        tt('根据样品单 {no} 生成草稿？请在草稿中补齐物料、单位和仓库。已生成时将打开原单。').replace('{no}', source),
        tt(action.name), { confirmButtonText: tt('确认'), cancelButtonText: tt('取消') },
      ).catch(() => false)
      if (!ok || !current()) return
      const result = unwrapStrict(await engine.callButton({
        panelCode: panel.value, buttonName: action.name, formData: { 编号: source }, buttonParam: {},
      }))
      const docNo = result?.编号
      if (!docNo || result.gotoPanel !== action.target) throw new Error('生单失败')
      const path = '/panelx/list/' + action.target
      const message = result.已存在 ? tt('已有关联单据 {no}') : tt('已生成草稿 {no}')
      ElMessage.success(message.replace('{no}', docNo))
      if (!current()) return
      if (targetDirty(action.target, path)) {
        ElMessage.info(tt('目标页有未保存的修改，请保存后再打开关联单据'))
        return
      }
      router.push({ path, query: { docNo } })
    } catch (e) {
      const message = engine.errMsg(e)
      const quantity = message?.match(/^第 (\d+) 行样品数量须为正数/)
      if (quantity) ElMessage.error(tt('第 {line} 行样品数量须为正数，最多十二位整数、四位小数').replace('{line}', quantity[1]))
      else if (e.code === 403) ElMessage.error(tt('未获此样品生单权限'))
      else if (['样品单通过审核后才能生单', '样品单没有明细，无法生单', '未找到该单据（可能已作废或没有查看权限）'].includes(message)) {
        ElMessage.error(tt(message))
      } else ElMessage.error(tt('生单失败'))
    } finally {
      busy.value = false
    }
  }
  return { actions, ready, busy, generate }
}
