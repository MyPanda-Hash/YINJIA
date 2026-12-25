<template>
  <el-input v-if="editable" :model-value="editing ? raw : moistureText(modelValue)"
            size="small" maxlength="49" class="rs-t-in"
            @focus="begin" @blur="editing = false" @input="update" />
  <AnnotatedText v-else class="rs-txt" :text="moistureText(modelValue)" :field-key="fieldKey" />
</template>

<script setup>
import { ref } from 'vue'
import AnnotatedText from './AnnotatedText.vue'
import { moistureText } from '../mold/recipeSheet.js'

const props = defineProps({ modelValue: [Number, String], editable: Boolean, fieldKey: String })
const emit = defineEmits(['update:modelValue'])
const editing = ref(false)
const raw = ref('')

function begin() {
  raw.value = moistureText(props.modelValue).replace(/%$/, '')
  editing.value = true
}
function update(value) {
  raw.value = value
  emit('update:modelValue', moistureText(value))
}
</script>
