-- 仅在 SQL Server 会话临时表中构造故障。执行器把修复脚本中的 dbo. 表限定符替换成 # 后执行两次。
SET NOCOUNT ON;
SELECT panel_code,group_col,head_table,line_table INTO #yj_panel FROM dbo.yj_panel WHERE panel_code='RD_SAMPLE_EXT';
SELECT label,col_name,place,panel_code INTO #yj_field FROM dbo.yj_field WHERE panel_code='RD_SAMPLE_EXT';
CREATE TABLE #rd_sample_ext_head(id int,单据编号 nvarchar(50),asp_cancel char(1),asp_user1 nvarchar(40),asp_time1 datetime2);
INSERT #rd_sample_ext_head VALUES (37,N'A-26121401',NULL,N'test','20261214 18:32:45.288');
CREATE TABLE #rd_sample_ext_detail(id int,单据编号 nvarchar(50),asp_cancel char(1),asp_user1 nvarchar(40),asp_time1 datetime2,
    asp_user2 nvarchar(40),asp_time2 datetime2, 产品整体规格 nvarchar(50),炭棒规格 nvarchar(50),样品数量 nvarchar(50),
    组装要求 nvarchar(50),产品功能 nvarchar(50),背景 nvarchar(50),性能要求 nvarchar(50),配方及工艺要求 nvarchar(50));
INSERT #rd_sample_ext_detail(id,单据编号,asp_cancel,asp_user1,asp_time1,产品整体规格,炭棒规格,样品数量)
VALUES (22,'smm-2026-12-14-03','N','test','20261214 18:37:57.742','TEST-0001','X','1'),
       (23,'smm-2026-12-14-03','N','test','20261214 18:37:57.743','TEST-0002','Y','12'),
       (24,'A-26121401','N','test',GETDATE(),NULL,NULL,NULL),
       (25,'A-26121401','N','test',GETDATE(),NULL,NULL,NULL);
CREATE TABLE #yj_doc_status(panel_code varchar(32),doc_no nvarchar(50),pending char(1),saved char(1),shr nvarchar(30),
    pending_by nvarchar(30),pending_at datetime2(3),modify_state char(1),canceled char(1),archived char(1),stopped char(1),deleting char(1),approve_node int);
INSERT #yj_doc_status VALUES
('RD_SAMPLE_EXT','A-26121401','N','N',NULL,NULL,NULL,NULL,'N','N',NULL,NULL,NULL),
('RD_SAMPLE_EXT','smm-2026-12-14-03','N','N',NULL,NULL,NULL,NULL,'N','N',NULL,NULL,NULL),
('QC_INSP','IJ-2026-12-0028','Y','Y',NULL,'test','20261209 10:15:10.093',NULL,'N','N',NULL,NULL,1);
CREATE TABLE #yj_usage_log(id int,user_name nvarchar(40),doc_no nvarchar(50),panel_name nvarchar(30),action_name nvarchar(30),created_at datetime2);
INSERT #yj_usage_log VALUES
(249933,'test','smm-2026-12-14-03',N'外部开发样品申请单',N'保存为草稿','20261214 18:37:57.755'),
(249935,'test','A-26121401',N'外部开发样品申请单',N'保存为草稿','20261214 18:42:18.086'),
(248581,'test','IJ-2026-12-0028',N'来料检验单',N'提交审批','20261209 10:15:10.108');
CREATE TABLE #s_allno(comm varchar(8),dh nvarchar(50),lb varchar(12),ny varchar(10),asp_user1 nvarchar(40),asp_time1 datetime2,asp_cancel char(1));
INSERT #s_allno VALUES('0','smm-2026-12-14-03','SPW','2026-12','test','20261214 18:32:45.283','N');
SELECT TOP 0 panel_code,doc_no INTO #yj_attachment FROM dbo.yj_attachment;
SELECT TOP 0 panel_code,doc_no INTO #yj_doc_annotation FROM dbo.yj_doc_annotation;
SELECT TOP 0 * INTO #yj_form_approval FROM dbo.yj_form_approval;
CREATE TABLE #qc_insp(单据编号 nvarchar(50),asp_cancel char(1));
INSERT #qc_insp VALUES('IJ-2026-12-0028','N');
GO
