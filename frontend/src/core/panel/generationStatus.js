// 生单状态仅在送料暂收单展示，其他来源单仍可生单、回切刷新。
export const showsGenerationStatus = panelCode => panelCode === 'QC_RECV'
