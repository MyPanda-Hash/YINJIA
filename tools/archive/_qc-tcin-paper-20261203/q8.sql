SELECT (SELECT COUNT(*) FROM yj_field WHERE panel_code='QC_TC_IN' AND label=N'申请人') AS fld,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code='QC_TC_IN' AND label IN (N'产品开发部性能意见',N'产品开发部工艺意见',N'产品开发部签名',N'产品开发部日期',N'销售部意见',N'销售部签名',N'销售部日期')) AS gone,
       COL_LENGTH('dbo.qc_tc_in', N'申请人') AS col_len
SELECT seq,label,col_name,editable,hidden,visible FROM yj_field WHERE panel_code='QC_TC_IN' ORDER BY seq,id
