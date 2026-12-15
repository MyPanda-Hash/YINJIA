<template>
  <div ref="slot" class="sm-thumb" :class="{ compact }">
    <img v-if="image?.url" :key="image.url" :src="image.url" :alt="tt(face.label)"
         :class="compact ? 'sm-mini-img' : 'sm-face-img'"
         @click.stop="!image.pending && emit('open')" @error="onError">
    <div v-else-if="image?.failed" class="sm-retry">
      <button type="button" @click.stop="session.loadThumb(id, true)">{{ tt('重试预览') }}</button>
      <button type="button" @click.stop="emit('open')">{{ tt('看原图') }}</button>
    </div>
    <span v-else-if="id">…</span>
    <span v-else-if="hasPhoto(row, face.key)">{{ tt('已拍') }}</span>
    <span v-else>{{ tt(compact ? face.short : '未拍') }}</span>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { tt } from '@/i18n'
import { hasPhoto } from '@/business/selfmadePhoto'

const props = defineProps({
  session: { type: Object, required: true },
  row: { type: Object, required: true },
  face: { type: Object, required: true },
  compact: Boolean,
})
const emit = defineEmits(['open'])
const slot = ref(null)
const visible = ref(false)
const id = computed(() => props.session.remote(props.row, props.face.key))
const image = computed(() => props.session.preview(props.row, props.face.key))
let observer
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') { visible.value = true; return }
  observer = new IntersectionObserver(([entry]) => { visible.value = entry.isIntersecting })
  observer.observe(slot.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch([visible, id], ([shown, next]) => {
  if (shown && next) props.session.loadThumb(next)
})
function onError(event) {
  if (!image.value?.pending && image.value?.url === event.target.src) props.session.thumbError(id.value)
}
</script>

<style scoped>
.sm-thumb { display: grid; place-items: center; width: 100%; height: 120px; color: var(--el-text-color-secondary); }
.sm-thumb.compact { width: 44px; height: auto; min-height: 44px; flex: none; font-size: 12px; }
.sm-thumb img { width: 100%; height: 120px; object-fit: contain; cursor: zoom-in; }
.compact img { width: 44px; height: 44px; object-fit: cover; border-radius: 3px; }
.sm-retry { display: grid; grid-template-columns: minmax(0, 1fr); }
.sm-thumb button { min-height: 30px; padding: 2px; background: transparent; border: none; color: var(--el-color-primary); overflow-wrap: anywhere; }
</style>
