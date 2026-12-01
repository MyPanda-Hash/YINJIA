<!--
  PickCreateKindDialog.vue — 生成工单领料/退料单:**扫完工单码先选生成哪一种**(2026-12-02 新增)

  【用户口径】「扫码生成生产领料单(组装和混料),不要同时生成,现在需要和生产领料扫工单码一样做选择。」

  ⇒ 一个工单行会出两张单(组装领料 / 混料领料);以前扫一张工单**两张一起建**,
    现场还得手工把不要的那张作废。现在扫完先问一句「生成哪种」,选定后**只建那一张**。
    一次扫了多张工单(多选扫码)时问一次,这批都按同一个类型建。

  版式沿用 PickKindDialog(生产领料"扫工单码选打开哪张单")的形态:
  大按钮列表、命中区 64px 起、只用系统色 —— 车间戴手套/光线差也好点。
-->
<template>
  <el-dialog
    :model-value="modelValue"
    :title="tt('生成哪种领料单')"
    width="92%"
    append-to-body
    align-center
    class="pck-dlg"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <div class="pck-hint">{{ hintText }}</div>
    <div class="pck-list">
      <button type="button" class="pck-item is-asm" @click="pick('组装')">
        <span class="pck-icon"><el-icon><component :is="'Box'" /></el-icon></span>
        <span class="pck-main">
          <span class="pck-title">{{ tt('组装领料') }}</span>
          <span class="pck-sub">{{ tt('按《组装物料清单》领组装用的料') }}</span>
        </span>
        <span class="pck-go">{{ tt('选这个') }}</span>
      </button>
      <button type="button" class="pck-item is-mix" @click="pick('混料')">
        <span class="pck-icon"><el-icon><component :is="'Odometer'" /></el-icon></span>
        <span class="pck-main">
          <span class="pck-title">{{ tt('混料领料') }}</span>
          <span class="pck-sub">{{ tt('按《混料物料清单》领半成品要投的料') }}</span>
        </span>
        <span class="pck-go">{{ tt('选这个') }}</span>
      </button>
    </div>
    <div class="pck-foot">
      <el-button size="large" @click="emit('update:modelValue', false)">{{ tt('取消') }}</el-button>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'

const props = defineProps({
  /** v-model:是否显示 */
  modelValue: { type: Boolean, default: false },
  /** 这次要建的工单行:{woNo, line}[] —— 只用于把话说明白(几张、哪一张) */
  targets: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'pick'])

/** 提示语:一张就说单号,多张就说张数(现场多选扫码时问一次、这批同类型) */
const hintText = computed(() => {
  const list = Array.isArray(props.targets) ? props.targets : []
  if (list.length > 1) {
    return `${tt('这批')} ${list.length} ${tt('张工单统一生成哪种领料单?(一次只生成选中的这种,不会再两张一起生成)')}`
  }
  const t = list[0] || {}
  const label = `${t.woNo || ''}${Number(t.line) > 0 ? ' #' + t.line : ''}`
  return `${tt('工单')} ${label} ${tt('要生成哪种领料单?(一次只生成选中的这种,不会再两张一起生成)')}`
})

function pick(kind) {
  emit('pick', kind)
  emit('update:modelValue', false)
}
</script>

<style scoped>
.pck-hint { font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.6; margin-bottom: 10px; }
.pck-list { display: flex; flex-direction: column; gap: 10px; }
.pck-item {
  display: flex; align-items: center; gap: 10px; width: 100%; min-height: 68px;
  padding: 10px 12px; text-align: left; cursor: pointer;
  background: var(--el-bg-color); border: 1px solid var(--el-border-color); border-radius: 10px;
}
.pck-item:active { background: var(--el-fill-color-light); }
.pck-item.is-asm { border-left: 4px solid var(--el-color-primary); }
.pck-item.is-mix { border-left: 4px solid var(--el-color-warning); }
.pck-icon {
  flex: none; display: grid; place-items: center; width: 40px; height: 40px;
  border-radius: 10px; background: var(--el-fill-color); color: var(--el-text-color-primary);
}
.pck-icon :deep(.el-icon) { font-size: 20px; }
.pck-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.pck-title { font-size: 15px; font-weight: 600; }
.pck-sub { font-size: 12px; color: var(--el-text-color-secondary); }
.pck-go { flex: none; font-size: 13px; color: var(--el-color-primary); }
.pck-foot { display: flex; justify-content: flex-end; margin-top: 12px; }
</style>
