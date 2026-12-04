SELECT scope, ref_key, locale, text FROM yj_translation
WHERE (scope='field' AND ref_key IN (N'申请人',N'产品开发部性能意见',N'产品开发部工艺意见',N'产品开发部签名',N'产品开发部日期',N'销售部意见',N'销售部签名',N'销售部日期',N'品质部意见',N'检验数据记录单号'))
   OR (scope='panel' AND ref_key LIKE N'%不合格品处理单%')
ORDER BY ref_key, locale
