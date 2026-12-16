import { h, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import LabelPaperSelect from './LabelPaperSelect.vue'

// 没有独立打印表单的档案和采购入库单，在这里确认纸型。
export async function chooseLabelPaper() {
  const paper = ref('100x75')
  try {
    await ElMessageBox.confirm(() => h('div', [
      h(LabelPaperSelect, { modelValue: paper.value, 'onUpdate:modelValue': value => { paper.value = value } }),
      h('small', tt('纸宽 × 走纸长度，请与打印机纸张设置保持一致')),
    ]), tt('打印标识卡'), { confirmButtonText: tt('打印'), cancelButtonText: tt('取消') })
    return paper.value
  } catch (err) {
    if (err !== 'cancel' && err !== 'close') throw err
    return null
  }
}
