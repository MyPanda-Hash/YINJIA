import assert from 'node:assert/strict'
import { checkChunk, verifyRelease } from '../../../android/apk-release.mjs'

verifyRelease('1.0.46', files => {
  const check = checkChunk.bind(null, files)
  check('MobileFinishLabel', '成品打码', '补打', '/px/finishLabel/')
  check('MobileFrameLabel', '灌料', '框标', '/px/semi/frame/')
  check('WoBomSheet', '工单物料表', '/px/woBomSheet')
  check('MobileMixDoc', '分锅', '称量', '本锅')
  check('MobilePickDoc', '/reopen', '已发')
  assert.doesNotMatch(check('MobilePickList', '已发'), /fmtQty\s*\(/)
})
