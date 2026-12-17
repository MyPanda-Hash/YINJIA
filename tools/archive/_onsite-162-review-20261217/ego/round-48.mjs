import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log('读取复核', (await probe(['RD_APPROVAL','RD_PROD_INFO','RD_SPEC_DOC','RD_SPIKE_WATER','RD_FILTER_EFF','QC_INSP_REC'])).map(([code,status,n])=>[code,status,n]))
