import { h } from 'vue'
import { ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import LabelPaperSelect from './LabelPaperSelect.vue'
import { useLabelPaper } from '../ui/useLabelPaper'

// 没有独立打印表单的档案和采购入库单，在这里确认纸型。
export async function chooseLabelPaper(panelCode) {
  const paper = useLabelPaper('card:' + panelCode)
  try {
    await ElMessageBox.confirm(() => h(LabelPaperSelect, {
      modelValue: paper.value, 'onUpdate:modelValue': value => { paper.value = value },
    }), tt('打印标识卡'), { confirmButtonText: tt('打印'), cancelButtonText: tt('取消') })
    return paper.value
  } catch (err) {
    if (err !== 'cancel' && err !== 'close') throw err
    return null
  }
}
