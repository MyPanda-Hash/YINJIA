<template>
  <div class="sub-targets" role="group" :aria-label="tt('选择要替代的原物料')">
    <div class="sub-caption">
      <span><b>{{ pending.code }}</b> · {{ tt('选择要替代的原物料') }}</span>
      <el-button link @click="$emit('cancel')">{{ tt('取消') }}</el-button>
    </div>
    <button v-for="row in pending.targets" :key="row.编码" type="button"
            @click="$emit('choose', pending.raw, row.编码)">
      <b>{{ row.编码 }}</b> {{ row.名称 }} {{ row.规格 }}
    </button>
  </div>
</template>

<script setup>
import { tt } from '@/i18n'

defineProps({ pending: { type: Object, required: true } })
defineEmits(['choose', 'cancel'])
</script>

<style scoped>
.sub-targets { display: grid; gap: 6px; margin-top: 10px; overflow-wrap: anywhere; font-size: 13px; }
.sub-caption { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.sub-targets > button {
  background: var(--el-color-primary-light-9); color: var(--el-color-primary-dark-2);
  border: 1px solid var(--el-color-primary-light-7); border-radius: 6px; font-size: 14px;
  min-height: 44px; padding: 8px 12px; text-align: left; overflow-wrap: anywhere; cursor: pointer;
}
</style>
