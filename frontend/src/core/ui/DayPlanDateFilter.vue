<!-- DayPlanDateFilter.vue — 「日排产日期列」显示控制(2026-12-04)
     用户口径(截图「工单排产 · 排产明细——3号车间」,红框圈住日期列):
       「排产日期需要增加按钮可以隐藏日期,选择日期查看,可设置默认查看天数。
         当当前排产日期小于默认天数的时候就按原来形式显示」
     用法:工单排产(WorkOrderBoard)、生产工单·列表(WorkOrderList)两页表头各放一个,
     状态与取数口径走 @/core/ui/useDayPlanDateView + @/business/dayPlanView(纯函数,带单测)。

     交互(为什么是 split-button):
       · 左半 = 点一下直接**隐藏 / 显示**日期列(最常做的动作,一次点击到位,不弹窗);
       · 右半 caret = 菜单:「隐藏/显示日期列」+「日期列设置」;
       · 「日期列设置」弹窗:查看日期范围(选择日期查看)、默认查看天数(可设置,按账号存本机)。
       按钮上的 `2/16` = 本次显示几列 / 共有几列 —— 隐藏后是 `0/16`,一眼看出被藏了。
     口径(短列表全出 / 窗口 = 离今天最近的 N 列 / 选了范围只看范围内)全部在
     business/dayPlanView.js 文件头,这里只负责控件与提示文案。 -->
<template>
  <span class="dp-view">
    <el-dropdown split-button size="small" plain trigger="click" class="dp-view-dd"
                 :class="{ 'is-off': !shown }" @click="toggleShown" @command="onCommand">
      <el-icon class="dp-view-ico"><Calendar /></el-icon>
      <span class="dp-view-text">{{ tt('日期') }}</span>
      <span class="dp-view-cnt">{{ visible }}/{{ total }}</span>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="toggle">{{ shown ? tt('隐藏日期列') : tt('显示日期列') }}</el-dropdown-item>
          <el-dropdown-item command="set" divided>{{ tt('日期列设置') }}</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <!-- 设置弹窗(只做"选择日期查看"与"默认查看天数";显隐由按钮直接管) -->
    <el-dialog v-model="dialogVisible" :title="tt('日期列显示')" width="440px" append-to-body class="dp-view-dlg">
      <div class="dp-set">
        <div class="dp-set-row">
          <span class="dp-set-lb">{{ tt('查看日期') }}</span>
          <el-date-picker :model-value="range" type="daterange" unlink-panels size="small"
                          value-format="YYYY-MM-DD" :clearable="true" class="dp-set-picker"
                          :start-placeholder="tt('开始日期')" :end-placeholder="tt('结束日期')"
                          @update:model-value="(v) => emit('update:range', v || [])" />
        </div>
        <div class="dp-set-row">
          <span class="dp-set-lb">{{ tt('默认查看天数') }}</span>
          <el-input-number :model-value="days" :min="DAYS_MIN" :max="DAYS_MAX" :step="1" size="small"
                           controls-position="right" class="dp-set-days"
                           @update:model-value="onDays" />
          <span class="dp-set-unit">{{ tt('天') }}</span>
        </div>
        <div class="dp-set-hint">
          {{ tt('日期列不超过默认天数时全部显示（与原来一致）；超过时只显示离今天最近的这些天。选了日期范围就只显示范围内的列。') }}
        </div>
        <div v-if="hiddenByColumns" class="dp-set-warn">
          {{ tt('「列设置」里已关闭「日排产日期列」，这里打开也不会显示') }}
        </div>
        <div v-else-if="range.length && !visible" class="dp-set-warn">
          {{ tt('所选日期范围内没有日期列') }}
        </div>
      </div>
      <template #footer>
        <div class="dp-set-foot">
          <span class="dp-set-now">{{ tt('当前显示') }} {{ visible }} / {{ total }} {{ tt('列') }}</span>
          <el-button size="small" @click="resetPrefs">{{ tt('恢复默认') }}</el-button>
          <el-button size="small" type="primary" @click="dialogVisible = false">{{ tt('关闭') }}</el-button>
        </div>
      </template>
    </el-dialog>
  </span>
</template>

<script setup>
import { computed, ref } from 'vue'
import { Calendar } from '@element-plus/icons-vue'
import { tt } from '@/i18n'
import { DAY_VIEW_DAYS_MIN, DAY_VIEW_DAYS_MAX, DAY_VIEW_DEFAULT_DAYS, clampViewDays } from '@/business/dayPlanView'

const props = defineProps({
  /** 是否显示日期列(本机偏好) */
  shown: { type: Boolean, default: true },
  /** 查看日期范围 ['YYYY-MM-DD','YYYY-MM-DD'];[] = 不看范围(按默认天数) */
  range: { type: Array, default: () => [] },
  /** 默认查看天数(可设置,1~200) */
  days: { type: Number, default: DAY_VIEW_DEFAULT_DAYS },
  /** 后端返回的日期列总数 */
  total: { type: Number, default: 0 },
  /** 本次实际显示的列数 */
  visible: { type: Number, default: 0 },
  /** 「列设置」里「日排产日期列」伪列被关掉 ⇒ 这里打开也不显示,给提示(不装作生效) */
  hiddenByColumns: { type: Boolean, default: false },
})
const emit = defineEmits(['update:shown', 'update:range', 'update:days'])

const DAYS_MIN = DAY_VIEW_DAYS_MIN
const DAYS_MAX = DAY_VIEW_DAYS_MAX
const dialogVisible = ref(false)

const shownNow = computed(() => props.shown)
/** 左半按钮:点一下 = 隐藏 / 显示(最常用动作,不用进菜单/弹窗) */
function toggleShown() { emit('update:shown', !shownNow.value) }
function onCommand(cmd) {
  if (cmd === 'toggle') toggleShown()
  else if (cmd === 'set') dialogVisible.value = true
}
/** 天数:清空/非法 ⇒ 回默认值,不把 null 传给窗口计算 */
function onDays(v) { emit('update:days', clampViewDays(v)) }
/** 恢复默认:显示 + 不选范围 + 默认天数(本机偏好,不动「列设置」里那份共享设置) */
function resetPrefs() {
  emit('update:shown', true)
  emit('update:range', [])
  emit('update:days', DAY_VIEW_DEFAULT_DAYS)
}
</script>

<style scoped>
.dp-view { display: inline-flex; flex: none; }
/* split-button 自带两个按钮,让它们像一个小控件:图标+文字+计数,隐藏时整体变灰 */
.dp-view-dd { --dp-view-gap: 3px; }
.dp-view-dd :deep(.el-button) { padding: 5px 8px; }
.dp-view-dd.is-off :deep(.el-button) { color: #909399; border-color: #dcdfe6; background: #f5f7fa; }
.dp-view-ico { margin-right: 3px; font-size: 13px; vertical-align: -2px; }
.dp-view-text { font-size: 12px; }
.dp-view-cnt { margin-left: 4px; font-size: 11px; font-variant-numeric: tabular-nums; color: #909399; }
.dp-view-dd.is-off .dp-view-cnt { color: #c0c4cc; }
/* 设置弹窗:标签定宽右对齐,控件一列对齐(与调拨弹窗同一套排版) */
.dp-set { display: flex; flex-direction: column; gap: 14px; padding: 2px 2px 4px; }
.dp-set-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
.dp-set-lb { flex: 0 0 110px; text-align: right; font-size: 13px; color: #606266; }
.dp-set-picker { flex: 1; min-width: 0; }
.dp-set-days { width: 120px; }
.dp-set-unit { font-size: 13px; color: #606266; }
.dp-set-hint { font-size: 12px; line-height: 1.6; color: #909399; }
.dp-set-warn { font-size: 12px; font-weight: 600; line-height: 1.6; color: #e6a23c; }
.dp-set-foot { display: flex; align-items: center; gap: 8px; }
.dp-set-now { margin-right: auto; font-size: 12px; color: #909399; font-variant-numeric: tabular-nums; }
</style>
