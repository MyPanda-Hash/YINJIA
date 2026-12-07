<!--
  MobileSelfmadePhoto.vue — 手机扫码 · **自制料制程拍照录入**(2026-12-05 新增)

  【用户口径(原话)】
  「自制料制成拍照录入:和已有开放的开发模板里的一样,现在客户需要选择比如多个子批次号可以按顺序拍照
   (需要在电脑上新增并且已经保存,登录手机后才可以看到,一个子批次号有正反两面要照,然后再到下一个。
   并且要方便拍错修改)。」

  ⇒ 两屏(同页两模式):
    ① 列表(`/panelx/list/MOBILE_SELFMADE_PHOTO`):电脑上**已新增并保存**的单据,带拍照进度;
    ② 单据(`?no=单据编号`):按 `序号` 顺序走子批次,一件拍**正面 + 反面**,两拍完自动跳下一件。

  【和「实验室记录手机登记」是同一套骨架】
  · 数据就是电脑端同一张单(RD_SELFMADE),不另建表 —— 手机拍的电脑端同一面板直接看到;
  · 照片走既有附件服务,锚点 `正面照片-<行id>` / `反面照片-<行id>`(与 `手机照片-<行id>` 同构);
  · 拍错修改 = 删掉那一面的附件再拍一张(同一行同一面,不会串行)。

  【为什么"当前一件"单独一大块】
  车间是"手里拿着一件货"在拍的:屏幕正中只放**这一件要拍的那一面**,
  拍完自动转下一件 —— 不用在小列表里找"下一张该拍哪"。
-->
<template>
  <div class="sm">
    <div class="sm-top">
      <span v-if="docMode" class="sm-back" @click="goList">‹</span>
      <div class="sm-head">
        <span class="sm-title">{{ docMode ? (head.材料名 || docNo) : tt('自制料制程拍照') }}</span>
        <span class="sm-sub">{{ docMode ? `${head.主批次 || ''} · ${docNo}` : tt('选一张电脑上已保存的单据,按子批次逐件拍流程卡和配料表') }}</span>
      </div>
      <span v-if="docMode" class="sm-state" :class="{ done: progress.done === progress.total && progress.total > 0 }">
        {{ progress.done }}/{{ progress.total }}
      </span>
      <el-button class="sm-refresh" size="small" :loading="loading" @click="reload">{{ tt('刷新') }}</el-button>
    </div>

    <div v-if="errText" class="sm-err">{{ errText }}</div>
    <div v-if="okText" class="sm-ok">{{ okText }}</div>

    <!-- ══════ 列表模式 ══════ -->
    <template v-if="!docMode">
      <section class="sm-card">
        <div class="sm-sec">{{ tt('查找单据') }}</div>
        <div class="sm-row">
          <el-input
            v-model="keyword"
            :placeholder="tt('单据编号 / 材料名 / 主批次')"
            size="large"
            clearable
            @keyup.enter="loadList"
          />
          <el-button type="primary" size="large" :loading="loading" @click="loadList">{{ tt('查询') }}</el-button>
        </div>
        <div class="sm-hint">
          {{ tt('这里只列电脑端「制程记录录入」已经保存的单据;手机上不建单') }}
        </div>
      </section>

      <section class="sm-card">
        <div class="sm-sec">
          <span>{{ tt('可拍照的单据') }}</span>
          <span class="sm-sec-num">{{ savedDocs.length }}</span>
          <span class="sm-sec-hint">{{ tt('只显示电脑端已保存的单据') }}</span>
        </div>
        <div v-if="!savedDocs.length" class="sm-empty">{{ tt('还没有已保存的制程记录:请先在电脑端新增并保存') }}</div>
      </section>

      <!--
        三段各自**独立一张卡**(2026-12-08 用户口径「每个展开应该是自己对应的,而不是合在一个大块里面」):
          ① 没录子批次(有才显示) ② 待拍照 ③ 已拍照完成(排最下方)
        每张卡 = 自己的段标题 + 自己那几张单据卡片;收起只影响**这一张卡**,不会把别段的单卷进同一个大块里。
        段边界仍由 business/selfmadePhoto.js#groupDocs 算(打平 rows + 每段 from/to)。
      -->
      <section
        v-for="sec in visibleSections"
        :key="sec.key"
        class="sm-card sm-card-group"
        :class="{ 'sm-card-done': sec.complete }"
      >
        <div class="sm-group" :class="{ done: sec.complete, collapsed: sec.collapsed }" @click="toggleGroup(sec.key)">
          <span class="sm-group-arrow">{{ sec.collapsed ? '▸' : '▾' }}</span>
          <span class="sm-group-lab">{{ tt(sec.label) }}</span>
          <span class="sm-group-num">{{ sec.total }}</span>
          <span v-if="sec.key === 'shoot'" class="sm-group-sub">
            {{ tt('已完成') }} {{ sec.done }} / {{ seriesOf(sec.key).total }} {{ tt('件') }}
          </span>
          <span v-else-if="sec.complete" class="sm-group-sub">{{ tt('照片数量完整') }}</span>
          <span class="sm-group-tip">{{ sec.collapsed ? tt('展开') : tt('收起') }}</span>
        </div>

        <div
          v-for="d in listRows.slice(sec.from, sec.to)"
          :key="d.单据编号"
          class="sm-doc"
          :class="{ 'sm-doc-blank': !shootableOf(d).canShoot, 'sm-doc-done': sec.complete }"
          @click="openDoc(d.单据编号)"
        >
          <div class="sm-doc-l1">
            <span class="sm-doc-no mono">{{ d.单据编号 }}</span>
            <span class="sm-doc-state" :class="{ done: docComplete(d), warn: !docComplete(d) && d.状态 === '待拍照' }">{{ tt(d.状态) }}</span>
          </div>
          <div class="sm-doc-l2">
            <span class="sm-doc-name">{{ d.材料名 || '—' }}</span>
            <span class="sm-doc-batch">{{ tt('主批次') }} {{ d.主批次 || '—' }}</span>
          </div>
          <div class="sm-doc-l3">
            <span><i>{{ tt('子批次') }}</i>{{ d.行数 }}</span>
            <span><i>{{ tt('已拍完') }}</i>{{ d.完成行数 }}/{{ d.行数 }}</span>
            <span><i>{{ tt('照片') }}</i>{{ d.已拍数 }}/{{ d.总照片数 }}</span>
            <span><i>{{ tt('日期') }}</i>{{ d.单据日期 || '—' }}</span>
          </div>
          <!-- 2026-12-07:行数为 0 的单点进去什么都拍不了,当场说清楚回电脑端做什么 -->
          <div v-if="!shootableOf(d).canShoot" class="sm-doc-tip" :class="shootableOf(d).tone">
            {{ shootableTip(d) }}
          </div>
        </div>

        <!-- 收起后仍让人知道这一张卡里还有什么,不点也能看出条数(标题上已有数字,这里只补一句空态) -->
        <div v-if="!sec.collapsed && !sec.total" class="sm-empty">{{ tt('这一组暂时没有单据') }}</div>
      </section>
    </template>

    <!-- ══════ 单据模式 ══════ -->
    <template v-else>
      <section class="sm-card">
        <div class="sm-kv"><span>{{ tt('单据编号') }}</span><b class="mono">{{ docNo }}</b></div>
        <div class="sm-kv"><span>{{ tt('材料名') }}</span><b>{{ head.材料名 || '—' }}</b></div>
        <div class="sm-kv"><span>{{ tt('主批次') }}</span><b class="mono">{{ head.主批次 || '—' }}</b></div>
        <div class="sm-kv"><span>{{ tt('录入人') }}</span><b>{{ head.录入人 || '—' }}</b></div>
        <div class="sm-kv"><span>{{ tt('拍照进度') }}</span><b class="num">{{ progress.done }}/{{ progress.total }} {{ tt('件') }} · {{ progress.shot }}/{{ progress.total * 2 }} {{ tt('张') }}</b></div>
        <el-progress :percentage="progress.percent" :stroke-width="8" :show-text="false" class="sm-prog" />
      </section>

      <!-- 当前要拍的一件 -->
      <section v-if="task" class="sm-card sm-task">
        <div class="sm-task-hd">
          <span class="sm-task-seq">{{ tt('第') }} {{ task.row.序号 || task.rowIndex + 1 }} {{ tt('件') }}</span>
          <span class="sm-task-batch mono">{{ task.row.子批次 || tt('未填子批次') }}</span>
        </div>
        <div class="sm-task-face" :class="task.face">
          {{ tt('请拍') }}<b>{{ tt(task.faceLabel) }}</b>
        </div>
        <div class="sm-task-prev">
          <div v-for="f in FACES" :key="f.key" class="sm-face-slot" :class="{ on: hasPhoto(task.row, f.key), cur: task.face === f.key }">
            <span class="sm-face-lab">{{ tt(f.label) }}</span>
            <!-- 2026-12-07:点照片看大图(用户口径「拍完照后能不能实现点击照片可以看效果」) -->
            <img
              v-if="thumbOf(task.row, f.key)"
              :src="thumbOf(task.row, f.key)"
              alt=""
              class="sm-face-img sm-zoomable"
              @click.stop="openPhoto(task.row, f.key, task.rowIndex)"
            />
            <span v-else class="sm-face-empty">{{ tt('未拍') }}</span>
          </div>
        </div>
        <div class="sm-task-btns">
          <el-button type="primary" size="large" :loading="uploading" @click="shoot">
            {{ tt('拍照') }}
          </el-button>
          <el-button size="large" class="sm-btn-retake" :disabled="!canClear" :loading="uploading" @click="clearFace">
            {{ tt('重拍') }}
          </el-button>
        </div>
        <div class="sm-hint">
          {{ tt('一件拍两面:先拍流程卡、后拍配料表;两张都有才算这一件完成,然后自动跳下一件') }}
          <span v-if="progress.shot > 0" class="sm-hint-zoom"> · {{ tt('点照片可放大看效果') }}</span>
        </div>
      </section>
      <section v-else class="sm-card sm-all-done">
        {{ progress.total > 0 ? tt('这张单的子批次已经全部拍完,可回列表看下一张') : tt('这张单没有子批次:请回电脑端补子批次后再拍') }}
      </section>

      <!-- 全部子批次(可单面重拍) -->
      <section class="sm-card">
        <div class="sm-sec"><span>{{ tt('子批次') }}</span><span class="sm-sec-num">{{ rows.length }}</span></div>
        <div v-for="(r, i) in rows" :key="r.行id" class="sm-line" :class="{ cur: task && task.rowIndex === i }">
          <div class="sm-line-main">
            <div class="sm-line-name">
              <span class="sm-line-seq">{{ r.序号 || i + 1 }}</span>
              <span class="mono">{{ r.子批次 || tt('未填子批次') }}</span>
              <span class="sm-tag" :class="rowTagClass(r)">{{ rowTagText(r) }}</span>
            </div>
            <div class="sm-line-faces">
              <div v-for="f in FACES" :key="f.key" class="sm-mini" :class="{ on: hasPhoto(r, f.key) }">
                <img
                  v-if="thumbOf(r, f.key)"
                  :src="thumbOf(r, f.key)"
                  alt=""
                  class="sm-mini-img sm-zoomable"
                  @click.stop="openPhoto(r, f.key, i)"
                />
                <span v-else class="sm-mini-empty">{{ tt(f.short) }}</span>
                <div class="sm-mini-btns">
                  <el-button
                    size="default"
                    :type="hasPhoto(r, f.key) ? 'warning' : 'primary'"
                    plain
                    @click.stop="shootFace(i, f.key)"
                  >{{ hasPhoto(r, f.key) ? tt('重拍') : tt('拍') }}</el-button>
                  <el-button v-if="hasPhoto(r, f.key)" size="default" text @click.stop="clearFaceOf(i, f.key)">✕</el-button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- 点照片看大图(2026-12-07):全屏黑色遮罩,点任意处关闭 —— 车间光线强,黑底比白底看得清 -->
    <div v-if="viewer.src" class="sm-viewer" @click="closeViewer">
      <img :src="viewer.src" alt="" class="sm-viewer-img" />
      <div class="sm-viewer-cap">{{ viewer.caption }}</div>
      <div class="sm-viewer-close">✕</div>
    </div>

    <!-- 隐藏的 file input(浏览器/手机网页:capture 直接拉相机) -->
    <input ref="fileEl" type="file" accept="image/*" capture="environment" hidden @change="onFilesPicked" />
  </div>
</template>

<script setup>
/**
 * 自制料制程拍照页(2026-12-05)。
 *
 * 纯逻辑在 business/selfmadePhoto.js(顺序/锚点/进度),接口与照片上传在
 * business/labMobileApi.js(与实验室记录手机登记**完全同一套**端点),
 * 原生相机在 business/nativeCamera.js(APK 壳内走 YkNative,网页退化为 file input)。
 */
import { computed, onActivated, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg } from '@/business/engine'
import {
  uploadPhoto, listPhotos, deletePhoto, loadAttachmentBlob, PHOTO_MAX_MB,
} from '@/business/labMobileApi'
import { hasNativeCamera, takeNativePhoto } from '@/business/nativeCamera'
import {
  FACES, hasPhoto, anchorOf, rowProgress, photoProgress, nextPhotoTask, docShootable,
  docComplete, groupDocs, isSavedDoc,
} from '@/business/selfmadePhoto'

const PANEL = 'RD_SELFMADE'
const route = useRoute()
const router = useRouter()

const docNo = computed(() => String(route.query.no || '').trim())
const docMode = computed(() => !!docNo.value)

const loading = ref(false)
const uploading = ref(false)
const errText = ref('')
const okText = ref('')
const keyword = ref('')
const docs = ref([])
/**
 * 列表分段的折叠状态(2026-12-08 用户口径「下面可以收缩和扩展」「已拍照完成的……也是可收缩可扩展的」)。
 *
 * <p>默认:「待拍照」展开,「已拍照完成」**收起**(现场手机上一眼就要看到还要拍的,完成的单不该占屏),
 * 「没录子批次」展开(那是要回电脑端处理的事)。记住用户点过什么,切回列表不会被重置。
 */
const collapsed = reactive({ noBatch: false, shoot: false, done: true })
const head = ref({})
const rows = ref([])
/** 当前要拍的那一面:子批次行 + face(顺序由 nextPhotoTask 算) */
const task = ref(null)
/** 附件清单缓存:key = 锚点(如 正面照片-12) → [{id,fileName}] */
const filesByAnchor = reactive({})
/** 缩略图 dataURL 缓存:key = 附件 id */
const thumbById = reactive({})

const progress = computed(() => photoProgress(rows.value))
const canClear = computed(() => !!task.value && hasPhoto(task.value.row, task.value.face))

/**
 * 列表口径(2026-12-08 用户口径「单据显示只显示已保存的单据(现在显示的垃圾单据太多了)」):
 * 后端已按「点过保存 / 录过子批次 / 拍过照片」过滤一遍(见 SelfmadePhotoService.docs),
 * 这里是**第二道** —— 后端是老 jar 时也不会把半成品列出来。判据在 business/selfmadePhoto.js。
 */
const savedDocs = computed(() => (docs.value || []).filter((d) => isSavedDoc(d)))
/** 打平后的列表行 + 三段边界(折叠的段不产出行);纯逻辑带单测 */
const grouped = computed(() => groupDocs(savedDocs.value, collapsed))
const sections = computed(() => grouped.value.sections)
/** 列表真正渲染的卡片(折叠的段已剔除) */
const listRows = computed(() => grouped.value.rows)
/** 段标题只在「有内容」时出现;「没录子批次」是异常态 —— 一条都没有就连标题都不显示 */
const visibleSections = computed(() => sections.value.filter((s) => s.key !== 'noBatch' || s.total > 0))

/** 某一段的总件数(段标题上「已完成 a / b 件」的分母) */
function seriesOf(key) {
  const list = key === 'noBatch'
    ? savedDocs.value.filter((d) => (Number(d.行数) || 0) <= 0)
    : savedDocs.value.filter((d) => (Number(d.行数) || 0) > 0 && docComplete(d) === (key === 'done'))
  return { total: list.reduce((s, d) => s + (Number(d.行数) || 0), 0) }
}

/** 收缩 / 展开某一段(点段标题即切换;只影响**这一张卡**,2026-12-08) */
function toggleGroup(key) {
  collapsed[key] = !collapsed[key]
}

const fileEl = ref(null)
/** 这一次选文件是给哪一面(没有 = 走"当前要拍的那一面") */
let shootTarget = null

function errTextOf(e) { return errMsg(e) || e?.response?.data?.message || e?.message || '' }
function goList() { router.push('/panelx/list/MOBILE_SELFMADE_PHOTO') }

onMounted(reload)
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  reload()
})
watch(docNo, () => { filesByAnchorClear(); thumbClear(); head.value = {}; rows.value = []; task.value = null; reload() })

async function reload() {
  if (docMode.value) await loadDoc()
  else await loadList()
}

async function loadList() {
  loading.value = true
  errText.value = ''
  try {
    const res = await request.get('/px/selfmade/docs', { params: { keyword: keyword.value } })
    // 拦截器 `return res.data` ⇒ 这个接口直接返回 {list, 条数, 照片字段}
    docs.value = (res && (res.list || res.data?.list)) || []
  } catch (e) {
    errText.value = errTextOf(e) || tt('加载单据失败')
  } finally {
    loading.value = false
  }
}

function openDoc(no) {
  errText.value = ''
  router.push({ path: '/panelx/list/MOBILE_SELFMADE_PHOTO', query: { no } })
}

async function loadDoc() {
  if (!docNo.value) return
  loading.value = true
  errText.value = ''
  try {
    const res = await request.get('/px/selfmade/doc', { params: { no: docNo.value } })
    const d = res.data?.data || res.data || {}
    head.value = d
    rows.value = Array.isArray(d.明细) ? d.明细 : []
    task.value = nextPhotoTask(rows.value, 0)
    await loadAllAttachments()
  } catch (e) {
    errText.value = errTextOf(e) || tt('加载单据失败')
  } finally {
    loading.value = false
  }
}

/** 把这张单每一行两面的附件清单 + 缩略图拉一遍(行数 ≤10,数量可控) */
async function loadAllAttachments() {
  for (const r of rows.value) {
    for (const f of FACES) {
      const anchor = anchorOf(f.key, r.行id)
      if (!anchor) continue
      try {
        const list = await listPhotos(PANEL, docNo.value, anchor)
        filesByAnchor[anchor] = list
        const first = list[0]
        if (first && !thumbById[first.id]) {
          const blob = await loadAttachmentBlob(first.id)
          thumbById[first.id] = URL.createObjectURL(blob)
        }
      } catch {
        filesByAnchor[anchor] = []
      }
    }
  }
}

function filesByAnchorClear() {
  for (const k of Object.keys(filesByAnchor)) delete filesByAnchor[k]
}
function thumbClear() {
  // 大图用的就是缩略图那个 objectURL:先关查看器再 revoke,否则遮罩里会变成裂图
  closeViewer()
  for (const k of Object.keys(thumbById)) {
    try { URL.revokeObjectURL(thumbById[k]) } catch { /* ignore */ }
    delete thumbById[k]
  }
}

/** 某一面的缩略图(取该面第一张附件) */
function thumbOf(row, faceKey) {
  const anchor = anchorOf(faceKey, row?.行id)
  if (!anchor) return ''
  const first = (filesByAnchor[anchor] || [])[0]
  return first ? (thumbById[first.id] || '') : ''
}

/**
 * 点照片看大图(2026-12-07 用户口径「拍完照后能不能实现点击照片可以看效果」)。
 *
 * <p>为什么不用 el-image / el-image-viewer:车间是手机 APK 壳(WebView)在拍,
 * 那个组件的全屏层要接管滚动与手势,实测在壳里会把整页顶动;这里一个 fixed 遮罩最简单也最稳。
 *
 * <p>**不额外发请求**:缩略图用的就是 `loadAttachmentBlob` 取回的**原图字节**
 * (只是 CSS 缩到 44×120px 显示),所以放大直接复用同一个 objectURL —— 点开是瞬时的。
 * 代价是 URL 只在 `thumbClear()` 之前有效,所以那边要顺手关掉查看器(见 thumbClear)。
 */
const viewer = reactive({ src: '', caption: '' })

/**
 * 打开大图。
 * @param {object} row 明细行
 * @param {string} faceKey 'front' | 'back'
 * @param {number} rowIndex 行下标(行没有序号时用来显示"第几件")
 */
function openPhoto(row, faceKey, rowIndex) {
  const src = thumbOf(row, faceKey)
  if (!src) return
  const face = FACES.find((f) => f.key === faceKey)
  const seq = row?.序号 || Number(rowIndex) + 1
  viewer.src = src
  viewer.caption = `${tt('第')} ${seq} ${tt('件')} · ${row?.子批次 || tt('未填子批次')} · ${tt(face?.label || '')}`
}

function closeViewer() {
  viewer.src = ''
  viewer.caption = ''
}

function rowTagText(r) {
  const p = rowProgress(r)
  if (p.done) return tt('已拍完')
  if (p.front || p.back) return tt('拍了一半')
  return tt('未拍')
}
function rowTagClass(r) {
  const p = rowProgress(r)
  return { done: p.done, warn: !p.done && (p.front || p.back) }
}

/** 列表卡片能否拍(判据在 business/selfmadePhoto.js,纯逻辑带单测) */
function shootableOf(d) {
  return docShootable(d)
}

/**
 * 行数为 0 的卡片给一句可操作的话(2026-12-07):
 * 原来只显示「无子批次」,现场看不懂该干什么,于是以为"手机坏了"。
 */
function shootableTip(d) {
  const s = docShootable(d)
  if (s.canShoot) return ''
  if (s.tone === 'blank') return tt('电脑端「新增」建的空壳单据,没填内容也没录子批次:请回电脑端填写保存,或删除它')
  return tt('这张单还没录子批次:请回电脑端补子批次后再拍')
}

/** 拍当前这件的那一面 */
async function shoot() {
  if (!task.value) return
  shootTarget = { rowIndex: task.value.rowIndex, face: task.value.face }
  await pickPhoto()
}

/** 拍指定行的指定面(列表里单面重拍) */
async function shootFace(rowIndex, face) {
  shootTarget = { rowIndex, face }
  await pickPhoto()
}

/** 调相机:APK 壳走原生相机,网页/手机浏览器走 file input(capture=environment) */
async function pickPhoto() {
  if (hasNativeCamera()) {
    try {
      const f = await takeNativePhoto()
      if (f) await uploadShot(f)
    } catch (e) {
      errText.value = String(e?.message || tt('拍照失败'))
    }
    return
  }
  fileEl.value?.click?.()
}

async function onFilesPicked(ev) {
  const files = Array.from(ev?.target?.files || [])
  if (ev?.target) ev.target.value = ''
  const f = files[0]
  if (!f) return
  await uploadShot(f)
}

/**
 * 上传这一面:**同一面已有照片时先删掉再传**(一张标签面只该有一张 —— 重拍就是替换)。
 * 删除走 /attachment/delete(服务端会把该行该列的文件名串重新同步)。
 */
async function uploadShot(file) {
  const target = shootTarget
  shootTarget = null
  if (!target) return
  const row = rows.value[target.rowIndex]
  if (!row) return
  const face = FACES.find((f) => f.key === target.face)
  const anchor = anchorOf(target.face, row.行id)
  if (!anchor) { errText.value = tt('这一行没有行 id:请先在电脑端保存单据'); return }
  if (file.size > PHOTO_MAX_MB * 1024 * 1024) {
    errText.value = `${tt('照片超过')} ${PHOTO_MAX_MB}MB`
    return
  }
  uploading.value = true
  errText.value = ''
  okText.value = ''
  closeViewer() // 这一面的旧图马上要被替换掉,先收起大图
  try {
    // 重拍 = 替换:先清掉这一面已有的附件(只影响这一行这一面)
    for (const old of (filesByAnchor[anchor] || [])) {
      try { await deletePhoto(old.id) } catch { /* 删不掉也继续传新的 */ }
      if (thumbById[old.id]) {
        try { URL.revokeObjectURL(thumbById[old.id]) } catch { /* ignore */ }
      }
      delete thumbById[old.id]
    }
    const res = await uploadPhoto({ panelCode: PANEL, docNo: docNo.value, fieldKey: anchor, file })
    row[face.field] = String(res?.names || '')
    filesByAnchor[anchor] = Array.isArray(res?.files) ? res.files : []
    const first = filesByAnchor[anchor][0]
    if (first) {
      const blob = await loadAttachmentBlob(first.id)
      thumbById[first.id] = URL.createObjectURL(blob)
    }
    okText.value = `${tt('已拍')} ${tt('第')} ${row.序号 || target.rowIndex + 1} ${tt('件')} · ${tt(face.label)}`
    // 顺序推进:这一件两面都齐了 → 下一件;否则同一件的另一面
    const after = rowProgress(row)
    task.value = after.done
      ? nextPhotoTask(rows.value, target.rowIndex + 1)
      : nextPhotoTask(rows.value, target.rowIndex)
    if (!task.value) okText.value = tt('这张单的子批次已经全部拍完')
  } catch (e) {
    errText.value = errTextOf(e) || tt('照片上传失败')
  } finally {
    uploading.value = false
  }
}

/** 「重拍」按钮的另一种用法:清空当前这一面(拍了但还没拍新的) */
async function clearFace() {
  if (!task.value) return
  await clearFaceOf(task.value.rowIndex, task.value.face)
}

/** 删掉某行某面的照片(带确认;拍错修改的主要入口) */
async function clearFaceOf(rowIndex, faceKey) {
  const row = rows.value[rowIndex]
  if (!row) return
  const face = FACES.find((f) => f.key === faceKey)
  const anchor = anchorOf(faceKey, row.行id)
  if (!anchor) return
  const list = filesByAnchor[anchor] || []
  if (!list.length) { errText.value = tt('这一面还没有照片'); return }
  try {
    await ElMessageBox.confirm(
      `${tt('删掉')} ${tt('第')} ${row.序号 || rowIndex + 1} ${tt('件')} · ${tt(face.label)} ${tt('的照片?删掉后可以重拍。')}`,
      tt('重拍'),
      { type: 'warning', confirmButtonText: tt('删掉'), cancelButtonText: tt('取消') },
    )
  } catch { return }
  uploading.value = true
  closeViewer() // 要删的那张可能正开着大图
  try {
    for (const old of list) {
      try { await deletePhoto(old.id) } catch { /* ignore */ }
      if (thumbById[old.id]) {
        try { URL.revokeObjectURL(thumbById[old.id]) } catch { /* ignore */ }
      }
      delete thumbById[old.id]
    }
    filesByAnchor[anchor] = []
    row[face.field] = ''
    task.value = nextPhotoTask(rows.value, rowIndex)
    okText.value = tt('已删除,可以重拍')
    ElMessage.success(tt('已删除'))
  } catch (e) {
    errText.value = errTextOf(e) || tt('删除失败')
  } finally {
    uploading.value = false
  }
}
</script>

<style scoped>
.sm { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; max-width: 1180px; margin: 0 auto; padding: 0 0 16px; background: var(--el-bg-color-page); min-height: calc(100vh - 130px); }
.sm * { box-sizing: border-box; }
.sm-top { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 12px; background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter); }
.sm-back { flex: none; width: 28px; font-size: 24px; line-height: 1; color: var(--el-text-color-regular); cursor: pointer; user-select: none; }
.sm-head { display: flex; flex-direction: column; min-width: 0; }
.sm-title { font-size: 16px; font-weight: 600; }
.sm-sub { font-size: 11px; color: var(--el-text-color-secondary); }
.sm-state { margin-left: auto; padding: 0 8px; border-radius: 4px; font-size: 12px; background: var(--el-color-info-light-9); color: var(--el-color-info-dark-2); }
.sm-state.done { background: var(--el-color-success-light-8); color: var(--el-color-success-dark-2); }
.sm-refresh { flex: none; margin-left: 6px; }

.sm-card { margin: 10px 12px 0; padding: 12px; background: var(--el-bg-color); border-radius: 8px; border: 1px solid var(--el-border-color-lighter); }
.sm-sec { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.sm-sec-num { min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center; background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px; font-weight: 400; }
.sm-row { display: flex; align-items: center; gap: 8px; }
.sm-row :deep(.el-input) { flex: 1; min-width: 0; }
.sm-row :deep(.el-button) { height: 44px; min-width: 64px; margin-left: 0; }
.sm-row :deep(.el-input__wrapper) { min-height: 44px; }
.sm-row :deep(.el-input__inner) { font-size: 16px; }
.sm-hint { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; }

.sm-kv { display: flex; align-items: baseline; gap: 8px; padding: 2px 0; font-size: 13px; }
.sm-kv > span { width: 76px; flex: none; color: var(--el-text-color-secondary); }
.sm-kv > b { font-weight: 500; min-width: 0; word-break: break-all; }
.sm-prog { margin-top: 8px; }

.sm-doc { margin-top: 8px; padding: 10px; border-radius: 6px; background: var(--el-fill-color-lighter); border-left: 3px solid var(--el-color-warning); cursor: pointer; }
/* 已拍照完成段:整卡压成绿色左边条 + 略淡,与"还要拍"的一眼分开(2026-12-08) */
.sm-doc-done { border-left-color: var(--el-color-success); opacity: .9; }

/* ── 三段各自一张卡(2026-12-08 用户口径「每个展开应该是自己对应的,而不是合在一个大块里面」)──
   每张卡的标题行就是可点的折叠条:负 margin 把标题铺满卡片内边距,视觉上像卡片自带的一条标题带。 */
.sm-card-group { padding: 10px 12px 12px; }
.sm-card-group .sm-group { margin: -10px -12px 0; padding: 10px 12px; border-radius: 8px 8px 0 0; background: transparent; }
.sm-card-group .sm-group.done { background: var(--el-color-success-light-9); }
/* 收起时整张卡只剩标题条 ⇒ 标题条自己圆成一张小卡 */
.sm-card-group .sm-group.collapsed { border-radius: 8px; }
.sm-card-done { border-color: var(--el-color-success-light-7); }

/* 段标题(可点收缩/展开):整行 44px 高,车间手指好按 */
.sm-group {
  display: flex; align-items: center; gap: 6px;
  font-size: 13px; font-weight: 600; color: var(--el-text-color-primary);
  cursor: pointer; user-select: none; min-height: 44px; box-sizing: border-box;
}
.sm-group.done { color: var(--el-color-success-dark-2); }
.sm-group-arrow { flex: none; width: 14px; font-size: 12px; }
.sm-group-lab { flex: none; }
.sm-group-num { min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px; font-weight: 500; }
.sm-group.done .sm-group-num { background: var(--el-bg-color); color: var(--el-color-success-dark-2); }
.sm-group-sub { font-size: 11px; font-weight: 400; color: var(--el-text-color-secondary); }
.sm-group-tip { margin-left: auto; font-size: 11px; font-weight: 400; color: var(--el-text-color-placeholder); }
.sm-sec-hint { margin-left: auto; font-size: 11px; font-weight: 400; color: var(--el-text-color-secondary); }
.sm-doc-l1 { display: flex; align-items: center; gap: 8px; }
.sm-doc-no { font-size: 14px; font-weight: 600; }
.sm-doc-state { margin-left: auto; padding: 0 6px; border-radius: 4px; font-size: 11px; background: var(--el-color-info-light-9); color: var(--el-color-info-dark-2); }
.sm-doc-state.done { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.sm-doc-state.warn { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sm-doc-l2 { margin-top: 4px; display: flex; align-items: baseline; gap: 8px; font-size: 12px; }
.sm-doc-name { color: var(--el-text-color-regular); }
.sm-doc-batch { margin-left: auto; color: var(--el-text-color-secondary); }
.sm-doc-l3 { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; color: var(--el-text-color-regular); }
.sm-doc-l3 i { font-style: normal; color: var(--el-text-color-secondary); margin-right: 3px; }
/* 行数为 0、点进去也拍不了的单据:整卡压灰 + 一句可操作提示(2026-12-07) */
.sm-doc-blank { border-left-color: var(--el-color-info-light-5); opacity: .78; }
.sm-doc-tip { margin-top: 6px; padding: 4px 6px; border-radius: 4px; font-size: 11px; line-height: 1.5;
  background: var(--el-color-info-light-9); color: var(--el-color-info-dark-2); }
.sm-doc-tip.warn { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }

/* 当前一件:大按钮、大图,车间单手可点 */
.sm-task { border-left: 3px solid var(--el-color-primary); }
.sm-task-hd { display: flex; align-items: baseline; gap: 8px; }
.sm-task-seq { font-size: 15px; font-weight: 600; }
.sm-task-batch { margin-left: auto; font-size: 12px; color: var(--el-text-color-secondary); }
.sm-task-face { margin: 10px 0; font-size: 14px; color: var(--el-text-color-regular); }
.sm-task-face b { margin-left: 4px; font-size: 20px; color: var(--el-color-primary); }
.sm-task-prev { display: flex; gap: 10px; }
.sm-face-slot { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px; border-radius: 6px; background: var(--el-fill-color-lighter); border: 1px dashed var(--el-border-color); }
.sm-face-slot.on { border-style: solid; border-color: var(--el-color-success); background: var(--el-color-success-light-9); }
.sm-face-slot.cur { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
.sm-face-lab { font-size: 11px; color: var(--el-text-color-secondary); }
.sm-face-img { width: 100%; max-height: 120px; object-fit: cover; border-radius: 4px; }
.sm-face-empty { font-size: 12px; color: var(--el-text-color-placeholder); padding: 22px 0; }
.sm-task-btns { margin-top: 10px; display: flex; gap: 8px; }
.sm-task-btns :deep(.el-button) { flex: 1; height: 52px; margin: 0; font-size: 16px; }
/* 重拍:车间单手戴手套按,比「拍照」再大一号、给醒目的橙色描边(2026-12-07 用户口径「重拍按钮大一点」) */
.sm-task-btns :deep(.el-button.sm-btn-retake) {
  height: 56px; flex: 1.1; font-size: 17px; font-weight: 600;
  border-width: 2px; border-color: var(--el-color-warning); color: var(--el-color-warning-dark-2);
}
.sm-task-btns :deep(.el-button.sm-btn-retake:not(.is-disabled):hover) {
  background: var(--el-color-warning-light-9); border-color: var(--el-color-warning);
}
/* 点照片看大图:可点的图给放大手势,配合下面那句「点照片可放大看效果」 */
.sm-zoomable { cursor: zoom-in; }
.sm-zoomable:active { opacity: .82; }
.sm-hint-zoom { color: var(--el-color-primary); }

/* 大图遮罩(点任意处关闭):黑底、图片居中铺满但不裁切 */
.sm-viewer { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center;
  padding: 24px 16px; background: rgba(0, 0, 0, .93); }
.sm-viewer-img { max-width: 100%; max-height: 100%; object-fit: contain; }
.sm-viewer-cap { position: absolute; left: 0; right: 0; bottom: 20px; padding: 0 56px; text-align: center;
  font-size: 13px; line-height: 1.5; color: #fff; opacity: .92; word-break: break-all; }
.sm-viewer-close { position: absolute; top: 12px; right: 12px; width: 40px; height: 40px;
  display: flex; align-items: center; justify-content: center; border-radius: 50%;
  font-size: 18px; color: #fff; background: rgba(255, 255, 255, .18); }

.sm-all-done { text-align: center; font-size: 13px; color: var(--el-color-success-dark-2); background: var(--el-color-success-light-9); line-height: 1.7; }

.sm-line { padding: 8px 0; border-bottom: 1px dashed var(--el-border-color-lighter); }
.sm-line:last-child { border-bottom: 0; }
.sm-line.cur { background: var(--el-color-primary-light-9); border-radius: 6px; }
.sm-line-name { display: flex; align-items: center; gap: 6px; font-size: 13px; flex-wrap: wrap; }
.sm-line-seq { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--el-fill-color); font-size: 11px; color: var(--el-text-color-secondary); }
.sm-tag { padding: 0 6px; border-radius: 8px; font-size: 10px; line-height: 16px; background: var(--el-fill-color); color: var(--el-text-color-secondary); }
.sm-tag.done { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.sm-tag.warn { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sm-line-faces { margin-top: 6px; display: flex; gap: 10px; }
.sm-mini { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; padding: 4px; border-radius: 4px; background: var(--el-fill-color-lighter); }
.sm-mini.on { background: var(--el-color-success-light-9); }
.sm-mini-img { width: 44px; height: 44px; object-fit: cover; border-radius: 3px; flex: none; }
.sm-mini-empty { width: 44px; height: 44px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 3px; background: var(--el-fill-color); font-size: 12px; color: var(--el-text-color-placeholder); }
/* 逐行「拍 / 重拍」:原来是 text + small(字小到现场按不准),2026-12-07 改成实体按钮并放大 */
.sm-mini-btns { display: flex; flex-direction: column; gap: 4px; margin-left: auto; flex: none; }
.sm-mini-btns :deep(.el-button) { margin: 0; min-height: 36px; min-width: 62px; padding: 0 12px; font-size: 13px; }
.sm-mini-btns :deep(.el-button + .el-button) { margin-left: 0; }

.sm-empty { padding: 16px 0; text-align: center; font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.6; }
.sm-err, .sm-ok { margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; }
.sm-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sm-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; }
.num { font-variant-numeric: tabular-nums; }
</style>
