import { computed, h, ref, toValue } from 'vue'
import { ElMessage, ElNotification } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '../panel-runtime.js'
import { useLabelPaper } from './useLabelPaper.js'

// 初打、补打、试打使用当前入口的纸型。采购、供应商、历史送货单分别记忆。
export function useMaterialLabelPrint(scope) {
  const engine = usePanelRuntime()
  const paper = useLabelPaper(scope)
  const orderRoll = computed(() => toValue(scope) === 'material:PU_ORDER')
  const paperSize = computed(() => orderRoll.value ? '75x100' : paper.value)
  const busy = ref(false)
  let notice

  async function printProductCards(rows, { onDone, sample = false } = {}) {
    const size = paper.value
    const sheet = paperSize.value
    const direction = orderRoll.value ? (size === '100x75' ? tt('横向') : tt('纵向')) : ''
    try {
      if (!rows.some(r => r?.编码)) throw new Error('No material codes')
      return await engine.printProductCards(rows, {
        paper: size, sample, onDone,
        ...(orderRoll.value ? { orderRoll: true } : {}),
        onPdf(pdf, sent) {
          notice?.close()
          const url = URL.createObjectURL(pdf)
          const title = sample ? tt('试打样张') : tt('材料码')
          notice = ElNotification({
            title: title + ' · ' + sheet.replace('x', ' × ') + ' mm' + (direction ? ' · ' + direction : ''),
            message: h('div', [
              h('div', sent ? tt('若未弹出打印窗口，可下载后打印。') : tt('请下载标签 PDF 后打印。')),
              h('a', { href: url, download: title + '-' + sheet + (direction ? '-' + direction : '') + '.pdf',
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
        规格: paperSize.value.replace('x', ' × ') + ' mm', 数量: 1, 批次: 'TEST',
      }], { sample: true })
    } finally {
      busy.value = false
    }
  }
  return { paper, busy, printProductCards, printSample, orderRoll }
}
