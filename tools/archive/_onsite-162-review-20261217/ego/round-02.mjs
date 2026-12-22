import {task,p,site,shot,gate,view,probe} from './common.mjs'
console.log(await p.url(),String(await p.snapshot()).slice(0,245))
await gate()
console.log(await probe(['QC_INSP_REC','QC_SELF_INSP_REC','QC_SCP','QC_SCY','QC_BHG','QC_INSP_REQ','PU_ORDER','RD_APPROVAL','RD_PROD_INFO','RD_SPEC_DOC','RD_SPIKE_WATER','RD_FILTER_EFF','RD_ALKALINE','RD_SCALE','RD_MINERAL','RD_ANTIBACT','RD_RO_PROTECT','RD_SOAK','RD_DROP_PREC']))
