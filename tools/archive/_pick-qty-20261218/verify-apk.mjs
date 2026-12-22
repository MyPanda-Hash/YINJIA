import { checkChunk, verifyRelease } from '../../../android/apk-release.mjs'

// 检查安装包内置的仓库发料组件。点击与分摊行为由 ego 实测。
verifyRelease('1.0.54', files => {
  checkChunk(files, 'MobilePickDoc', '本轮实发', 'closest(".el-input")', 'closest(".mp-qty")')
})
