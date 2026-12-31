<template>
  <div ref="grid" class="asm-grid">
    <table>
      <colgroup>
        <col style="width:16%" /><col style="width:28%" /><col /><col style="width:15%" /><col style="width:72px" />
      </colgroup>
      <thead>
        <tr>
          <th v-for="key in ASM_ROW_KEYS" :key="key" scope="col">{{ tt(key) }}</th>
          <th class="actions" scope="col">{{ tt('操作') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row.id">
          <td v-for="key in ASM_ROW_KEYS" :key="key" class="field" @click="focusCell">
            <el-input v-model="row.cells[key]" type="textarea" size="small" :aria-label="tt(key)"
              :autosize="{ minRows: 1 }" resize="none" />
          </td>
          <td class="actions">
            <button type="button" :title="tt('在本行下方插入一行')" @click="insert(index + 1)">＋</button>
            <button type="button" :title="tt('删除本行')" @click="removeAsmRow(rows, index)">×</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { tt } from '@/i18n'
import { ASM_ROW_KEYS, asmDraftRow, removeAsmRow } from './asmVariantRows.js'

const props = defineProps({ rows: { type: Array, required: true } })
const grid = ref(null)

function focusCell(event) {
  event.currentTarget.querySelector('textarea')?.focus()
}
async function insert(index) {
  props.rows.splice(index, 0, asmDraftRow())
  await nextTick()
  grid.value?.querySelectorAll('tbody tr')[index]?.querySelector('textarea')?.focus()
}
</script>

<style scoped>
.asm-grid {
  width: 100%; max-height: min(320px, 34vh); overflow: auto;
  box-sizing: border-box; border: 1px solid var(--el-border-color-lighter); border-radius: 3px;
}
table { width: 100%; min-width: 620px; table-layout: fixed; border-spacing: 0; font-size: 12px; color: var(--el-text-color-regular); }
th, td { padding: 0; vertical-align: top; }
th {
  position: sticky; top: 0; z-index: 1; padding: 7px 10px; text-align: left; line-height: 18px;
  color: var(--el-text-color-regular); background: var(--el-fill-color-light); border-bottom: 1px solid var(--el-border-color-lighter);
}
th + th, td + td { border-left: 1px solid var(--el-border-color-lighter); }
tbody tr + tr td { border-top: 1px solid var(--el-border-color-lighter); }
.field { cursor: text; scroll-margin-top: 34px; }
.field:focus-within { box-shadow: inset 0 0 0 1px var(--el-color-primary); }
.field :deep(.el-textarea) { display: block; }
td :deep(.el-textarea__inner) {
  padding: 8px 10px; border-radius: 0; box-shadow: none; background: transparent; font-size: 13px; line-height: 1.6;
  scroll-margin-top: 34px;
}
.actions { text-align: center; }
th.actions { padding-inline: 4px; overflow-wrap: anywhere; }
button { width: 26px; height: 36px; padding: 0; border: 0; background: none; color: var(--el-color-primary); cursor: pointer; font-size: 15px; }
button + button { color: var(--el-color-danger); }
button:hover { background: var(--el-fill-color); }
</style>
