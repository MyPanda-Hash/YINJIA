import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { useDayPlanDateView } from '@core/ui/useDayPlanDateView'
import { WO_BOARD_COLUMNS, WO_BOARD_FROZEN_PROPS, WO_BOARD_DEFAULT_PINS, DAY_PLAN_COL_PROP, boardColumnProps, boardRenderColumns, clampToScrollZone } from '@/business/woBoardColumns'
import { useReportColumns } from '@core/report/useReportColumns'
import { columnPinOf, normalizePin } from '@core/report/reportColumnSettings'

/** 排产明细列设置与日期显示窗口。表头、数据和合计始终使用同一组可见列。 */
export function useWorkOrderBoardColumns(schedRows, planDates, planToday, account) {
  const BOARD_COL_PROPS = boardColumnProps()
  const {
    columnVisible, columnDraft,
    openDialog, saveDialog, cancelDialog, init: initColumns, resetDraft,
  } = useReportColumns(ref('WORK_ORDER_BOARD'), computed(() => BOARD_COL_PROPS), schedRows)

  /** 日期列显示窗口(2026-12-04 用户口径):隐藏 / 查看日期范围 / 默认查看天数 —— 口径全在
   *  business/dayPlanView.js(纯函数:短列表全出、窗口=离今天最近的 N 列、选了范围只看范围内);
   *  偏好按账号存本机(core/ui/useDayPlanDateView),与「列设置」里那份**全用户共享**的伪列互不覆盖。 */
  const { prefs: dayPrefs, viewDates: viewPlanDates, total: dateColTotal, visible: dateColVisible } =
    useDayPlanDateView(account, planDates, planToday)
  /** 「列设置」里的「日排产日期列」伪列是否仍开着(关掉 ⇒ 日期列整组不显示,新按钮弹窗要给提示) */
  const dayColFromSettings = computed(() => {
    const hit = columnDraft.value.find((c) => c.prop === DAY_PLAN_COL_PROP)
    return hit ? hit.visible !== false : true
  })
  /** 表格实际渲染的列序:冻结区(顺序锁定)在前 → 滚动区按草稿顺序,日期组在伪列位置整组展开
   *  (日期列用**本次显示的日期** viewPlanDates,不是后端给的全量 planDates) */
  const renderCols = computed(() => boardRenderColumns(columnDraft.value, WO_BOARD_COLUMNS, viewPlanDates.value))

  /** 弹窗里的列草稿:冻结区 4 列带 locked(只能显隐,顺序固定),其余可拖动/▲▼/改固定位置
   *  (2026-11-18 用户口径「列设置增加可以对列固定位置」);`pin` 是**生效值**(设置没存过就用默认冻结区)。 */
  const dialogColumns = computed(() => columnDraft.value
    .map((c) => ({
      ...c,
      locked: WO_BOARD_FROZEN_PROPS.includes(c.prop),
      pseudo: c.prop === DAY_PLAN_COL_PROP,
      pin: columnPinOf(c, WO_BOARD_DEFAULT_PINS),
    })))

  /** 勾选/取消勾选:只改草稿,点弹窗「保存」才落后端 */
  function onColToggle({ prop, visible }) {
    const col = columnDraft.value.find((c) => c.prop === prop)
    if (col) col.visible = visible
  }
  /** 改固定位置(只改草稿):冻结列恒固定左侧,不参与;其余列可固定左/右/取消固定 */
  function onColPin({ prop, pin }) {
    if (WO_BOARD_FROZEN_PROPS.includes(prop)) return
    const col = columnDraft.value.find((c) => c.prop === prop)
    if (col) col.pin = normalizePin(pin)
  }
  /** ▲/▼ 微调列顺序(只改草稿):delta=-1 上移/靠左,+1 下移/靠右;冻结列顺序锁定 ⇒ 直接忽略 */
  function onColMove({ prop, delta }) {
    if (WO_BOARD_FROZEN_PROPS.includes(prop)) return
    const arr = columnDraft.value
    const i = arr.findIndex((c) => c.prop === prop)
    if (i < 0) return
    const j = clampToScrollZone(arr, i + (Number(delta) || 0))
    if (j === i) return
    const [moved] = arr.splice(i, 1)
    arr.splice(j, 0, moved)
  }
  /** 拖动换位(下标基于草稿全量数组,只改草稿):冻结列不参与,滚动列不会被拖进冻结区 */
  function onColReorder({ from, to }) {
    const arr = columnDraft.value
    const a = Number(from)
    const b = Number(to)
    if (!Number.isInteger(a) || !Number.isInteger(b)) return
    if (a < 0 || b < 0 || a >= arr.length || b >= arr.length || a === b) return
    if (WO_BOARD_FROZEN_PROPS.includes(arr[a].prop)) return
    const target = clampToScrollZone(arr, b)
    if (target === a) return
    const [moved] = arr.splice(a, 1)
    arr.splice(target, 0, moved)
  }
  /**
   * 弹窗开/关:关(取消按钮或右上角 X)= **丢弃未保存的勾选与顺序**,回到后端已保存那份。
   * 不这么做的话,草稿即生效(renderCols 从草稿派生)⇒ 点「取消」列也已经被改掉了。
   */
  function onColumnDialogToggle(open) {
    if (open) { columnVisible.value = true; return }
    cancelDialog()
  }
  /** 保存列设置(失败如实提示,不谎报「已保存」) */
  async function saveColumns() {
    const ok = await saveDialog()
    if (ok) ElMessage.success(tt('已保存'))
    else ElMessage.warning(tt('保存失败'))
  }

  return {
    renderCols, dayPrefs, dateColTotal, dateColVisible, dayColFromSettings,
    columnVisible, dialogColumns, initColumns, openDialog, resetDraft, saveColumns,
    onColumnDialogToggle, onColToggle, onColPin, onColMove, onColReorder,
  }
}
