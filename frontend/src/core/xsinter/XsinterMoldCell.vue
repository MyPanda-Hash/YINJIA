<template>
  <div v-if="cell.moldStatus" class="xm-status no-print">
    <span v-if="link.loading">{{ tt('加载中…') }}</span>
    <button v-else-if="link.failed" type="button" @click="link.reload">{{ tt('读取失败，点击重试') }}</button>
    <span v-else-if="!link.workshop">{{ tt('请先选择生产车间') }}</span>
    <span v-else-if="!link.rows.length" class="xm-warn">{{ tt('该车间无模具，可手填') }}</span>
    <span v-else-if="link.current">{{ link.current.型号 }}</span>
    <span v-else :class="{ 'xm-warn': head.炭棒外径 && head.炭棒内径 }">
      {{ head.炭棒外径 && head.炭棒内径 ? tt('未匹配，请选模具') : tt('点击内外径选模具') }}
    </span>
  </div>
  <button v-else-if="cell.toleranceKey" type="button" class="xm-lib no-print"
          :title="tt(cell.toleranceKey)" @click.stop="$emit('manage', toleranceLibs[cell.toleranceKey])">
    {{ tt('公差标准库') }}
  </button>
  <div v-else class="xm-input" :data-dimension="cell.key">
    <el-autocomplete :model-value="head[cell.key] ?? ''" :fetch-suggestions="suggestions"
                     :debounce="0" :fit-input-width="false" size="small" :maxlength="20"
                     :aria-label="tt(cell.key)" :title="head[cell.key] || tt(cell.key)"
                     :popper-class="isTol ? 'xm-tolerance-options' : 'xm-mold-options'"
                     @update:model-value="v => link.edit(cell.key, v)"
                     @select="choice => choice.mold && link.pick(choice.mold)">
      <template #default="{ item }">
        <span v-if="item.mold">
          {{ item.mold.型号 }} · {{ tt('外径') }} {{ item.mold.炭棒外径 }} × {{ tt('内径') }} {{ item.mold.炭棒内径 }}
          <small> · {{ tt('模具出料口') }} {{ item.mold.模具尺寸 }} · {{ tt('中心杆') }} {{ item.mold.中心杆尺寸 }}</small>
        </span>
        <template v-else>{{ item.value }} <small v-if="item.isDefault"> · {{ tt('默认') }}</small></template>
      </template>
    </el-autocomplete>
    <span v-if="hasOptions" class="xm-arrow no-print" aria-hidden="true">⌄</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { toleranceLibs } from './moldLink.js'

const props = defineProps({ cell: Object, link: Object, head: Object })
defineEmits(['manage'])
const isTol = computed(() => !!toleranceLibs[props.cell.key])
const options = computed(() => isTol.value ? props.link.libraries[props.cell.key] || [] : props.link.rows)
const hasOptions = computed(() => !props.link.loading && options.value.length > 0)

// 手输每一笔都写回表头，不依赖回车或失焦选中第一项。已有值聚焦时也可换另一套模具。
function suggestions(_, done) {
  if (!hasOptions.value) return done([])
  const key = props.cell.key
  done(isTol.value ? options.value : options.value.map(mold => ({ value: mold[key], mold })))
}
</script>

<style scoped>
.xm-status, .xm-lib { display: block; margin: 3px auto 0; font-size: 11.5px; line-height: 1.35; }
.xm-status { color: #426778; font-weight: 400; }
.xm-status button, .xm-lib { border: none; background: transparent; color: #126a9c; cursor: pointer; padding: 0; }
.xm-status button:hover, .xm-lib:hover { text-decoration: underline; }
.xm-warn { color: #995612; }
.xm-input { position: relative; width: 100%; }
.xm-input :deep(.el-autocomplete) { width: 100%; }
.xm-input :deep(.el-input__wrapper) { padding: 0 1px !important; }
.xm-input :deep(.el-input__inner) { font-size: 12px !important; }
.xm-arrow { position: absolute; top: -5px; right: -2px; font-size: 11px; color: #126a9c; pointer-events: none; }
@media print { .no-print { display: none !important; } }
</style>
