import { checkChunk, verifyRelease } from '../../../android/apk-release.mjs'

verifyRelease('1.0.48', files => {
  const check = checkChunk.bind(null, files)
  check('PanelxList', '已有审批记录的单据编号不能更改或复用', '改号已保存，未能重新打开单据')
  check('FinishBin', '扫码', '/px/finishBin/')
  check('ProductionTrace', '/productionTrace/search')
  check('MobileFinishLabel', '成品打码', '补打', '/px/finishLabel/')
  check('MobileFrameLabel', '灌料', '框标', '/px/semi/frame/')
  check('WoBomSheet', '工单物料表', '/px/woBomSheet')
  check('MobileMixDoc', '分锅', '称量', '本锅')
  check('MobilePickDoc', '/reopen', '已发')
})
