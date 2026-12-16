<template>
  <div class="delivery-fields">
    <label>
      {{ tt('送货日期') }}
      <el-date-picker v-model="form.送货日期" type="date" value-format="YYYY-MM-DD" format="YYYY-MM-DD"
        size="small" :clearable="false" :editable="false" style="width: 140px" />
    </label>
    <label>
      {{ tt('送货地址') }}
      <el-select v-model="form.送货地址" size="small" style="width: min(370px, 64vw)">
        <el-option v-for="site in DELIVERY_SITES" :key="site" :label="site" :value="site" />
      </el-select>
    </label>
  </div>
</template>

<script setup>
import { tt } from '@/i18n'
import { DELIVERY_SITES } from '../panel/deliveryHeader.js'

const form = defineModel({ type: Object, required: true })
</script>

<style scoped>
.delivery-fields { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 22px; margin: 10px 0; }
.delivery-fields label { display: flex; align-items: center; gap: 8px; font-size: 13px; }
</style>
