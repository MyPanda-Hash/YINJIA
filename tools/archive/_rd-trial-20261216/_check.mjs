import {connect} from './_site.mjs'
for (const factory of ['YJ','YJ_TEST']) {
  const {list,board} = await connect(factory)
  for(const panelCode of ['RD_PROGRESS','RD_PLAN','RD_APPROVAL','RD_PROD_INFO']) {
    const docs = panelCode === 'RD_PROGRESS' ? await board() : await list(panelCode)
    console.log(factory,panelCode,docs.length,Object.keys(docs[0] || {}).join(','))
    if(panelCode!=='RD_PROD_INFO' && (factory==='YJ' || panelCode==='RD_PROGRESS')) {
      for (const d of docs) console.log([d.单据编号,d.文档编号,d.立项编号,d.立项文档编号,d.项目编号,d.项目名称,d['子项目/尺寸'],d.单据状态,d.状态,d.创建时间].filter(Boolean).join('|'))
    }
  }
}
