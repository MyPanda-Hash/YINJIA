import { h, ref } from 'vue'
import { ElMessage, ElNotification } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '../panel-runtime.js'
import { useLabelPaper } from './useLabelPaper.js'

// 采购订单和历史送货单的初打、补打、试打全部走同一纸型和 PDF。下载复用本次文件，绝不重新登记。
export function useMaterialLabelPrint() {
  const engine = usePanelRuntime()
  const paper = useLabelPaper()
  const busy = ref(false)
  let notice

  async function printProductCards(rows, { onDone, sample = false } = {}) {
    const size = paper.value
    try {
      if (!rows.some(r => r?.编码)) throw new Error('No material codes')
      return await engine.printProductCards(rows, {
        paper: size, sample, onDone,
        onPdf(pdf, sent) {
          notice?.close()
          const url = URL.createObjectURL(pdf)
          const title = sample ? tt('试打样张') : tt('材料码')
          notice = ElNotification({
            title: title + ' · ' + size.replace('x', ' × ') + ' mm',
            message: h('div', [
              h('div', sent ? tt('若未弹出打印窗口，可下载后打印。') : tt('请下载标签 PDF 后打印。')),
              h('a', { href: url, download: title + '-' + size + '.pdf',
                style: 'color:var(--el-color-primary);text-decoration:underline' }, tt('下载本次标签 PDF')),
            ]),
            position: 'bottom-right',
            duration: sent ? 60000 : 0,
            onClose: () => URL.revokeObjectURL(url),
          })
        },
      })
    } catch (e) {
      console.warn('[materialLabel] PDF:', e)
      ElMessage.error(sample ? tt('试打样张生成失败') : tt('打印单已登记，标签生成失败，请在已打印记录中补打。'))
      return false
    }
  }

  async function printSample() {
    if (busy.value) return
    busy.value = true
    try {
      await printProductCards([{
        订单编号: 'TEST-0001', 供应商名称: tt('试打样张'), 编码: 'TEST',
        规格: paper.value.replace('x', ' × ') + ' mm', 数量: 1, 批次: 'TEST',
      }], { sample: true })
    } finally {
      busy.value = false
    }
  }
  return { paper, busy, printProductCards, printSample }
}
