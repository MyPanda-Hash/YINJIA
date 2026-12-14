SELECT DB_NAME(),panel_code,label,col_name,place,seq,editable FROM yj_field WHERE (panel_code='QC_TC_IN' AND (seq<=60 OR label LIKE N'%编码%' OR label=N'检验数据记录单号')) OR (panel_code='QC_INSP_REC' AND label IN (N'物料编码',N'单号'));
SELECT OBJECT_NAME(object_id),name,max_length FROM sys.columns WHERE object_id IN (OBJECT_ID('qc_tc_in'),OBJECT_ID('qc_insp_rec')) AND name LIKE N'%编码%';
SELECT t.单据编号,t.检验数据记录单号,r.物料编码,l.inventory_code FROM qc_tc_in t LEFT JOIN qc_insp_rec r ON r.单据编号=t.检验数据记录单号 LEFT JOIN form_flow_link l ON l.target_panel_code='QC_TC_IN' AND l.target_form_no=t.单据编号 AND l.link_status='ACTIVE' WHERE ISNULL(t.asp_cancel,'N')<>'Y' ORDER BY t.id DESC;
SELECT locale,text FROM yj_translation WHERE scope='field' AND ref_key=N'物料编码' AND locale IN ('en','ja');
