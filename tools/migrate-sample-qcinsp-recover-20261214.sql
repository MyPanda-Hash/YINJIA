/* 仅恢复两张现场单据。旧号、行 ID、操作日志、时间和状态必须同时吻合。
   保留原样品行与原提交人和时间，不重走审批、不触发生单。 */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET LOCK_TIMEOUT 10000;

DECLARE @old nvarchar(50)=N'smm-2026-12-14-03', @new nvarchar(50)=N'A-26121401',
        @ij nvarchar(50)=N'IJ-2026-12-0028', @ext varchar(30)='RD_SAMPLE_EXT',
        @qc varchar(30)='QC_INSP', @user nvarchar(40), @at datetime2(3),
        @moved int=0, @trail int=0;

BEGIN TRY
    BEGIN TRAN;
    IF EXISTS (SELECT 1 FROM dbo.rd_sample_ext_head WITH (UPDLOCK,HOLDLOCK)
               WHERE id=37 AND 单据编号=@new AND ISNULL(asp_cancel,'N')<>'Y')
       AND EXISTS (SELECT 1 FROM dbo.rd_sample_ext_detail WITH (UPDLOCK,HOLDLOCK)
                   WHERE 单据编号=@old AND id IN (22,23) AND ISNULL(asp_cancel,'N')<>'Y')
    BEGIN
        SELECT @user=user_name FROM dbo.yj_usage_log WHERE id=249933 AND doc_no=@old
            AND action_name=N'保存为草稿' AND created_at>='20261214 18:37:57' AND created_at<'20261214 18:37:58';
        IF @user IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.yj_usage_log WHERE id=249935 AND doc_no=@new
            AND user_name=@user AND action_name=N'保存为草稿'
            AND created_at>='20261214 18:42:18' AND created_at<'20261214 18:42:19')
            THROW 51001, N'样品两次保存记录不吻合', 1;
        IF (SELECT COUNT(*) FROM dbo.yj_field WHERE panel_code=@ext AND place='detail' AND label=col_name
            AND label IN (N'产品整体规格',N'炭棒规格',N'样品数量',N'组装要求',N'产品功能',N'背景',N'性能要求',N'配方及工艺要求'))<>8
            OR NOT EXISTS (SELECT 1 FROM dbo.yj_panel WHERE panel_code=@ext AND group_col=N'单据编号'
                           AND head_table='rd_sample_ext_head' AND line_table='rd_sample_ext_detail')
            THROW 51002, N'样品字段映射已变化', 1;
        IF (SELECT COUNT(*) FROM dbo.rd_sample_ext_head WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号 IN (@old,@new))<>1
           OR NOT EXISTS (SELECT 1 FROM dbo.rd_sample_ext_head WHERE id=37 AND 单据编号=@new AND asp_user1=@user
              AND asp_time1>='20261214 18:32:45' AND asp_time1<'20261214 18:32:46')
           OR NOT EXISTS (SELECT 1 FROM dbo.s_allno WHERE dh=@old AND lb='SPW' AND asp_user1=@user
              AND asp_time1>='20261214 18:32:45' AND asp_time1<'20261214 18:32:46')
            THROW 51003, N'样品头或原始发号不吻合', 1;
        IF (SELECT COUNT(*) FROM dbo.yj_doc_status WITH (UPDLOCK,HOLDLOCK)
            WHERE panel_code=@ext AND doc_no IN (@old,@new) AND pending='N' AND saved='N'
            AND shr IS NULL AND pending_by IS NULL AND pending_at IS NULL AND modify_state IS NULL
            AND canceled='N' AND archived='N' AND ISNULL(stopped,'N')='N' AND ISNULL(deleting,'N')='N')<>2
           OR EXISTS (SELECT 1 FROM dbo.yj_form_approval WITH (UPDLOCK,HOLDLOCK)
                      WHERE panel_code=@ext AND form_no IN (@old,@new))
           OR EXISTS (SELECT 1 FROM dbo.yj_attachment WHERE panel_code=@ext AND doc_no=@old)
           OR EXISTS (SELECT 1 FROM dbo.yj_doc_annotation WHERE panel_code=@ext AND doc_no=@old)
            THROW 51004, N'样品状态或关联记录已变化', 1;
        IF (SELECT COUNT(*) FROM dbo.rd_sample_ext_detail WITH (UPDLOCK,HOLDLOCK)
            WHERE 单据编号 IN (@old,@new) AND ISNULL(asp_cancel,'N')<>'Y')<>4
            THROW 51005, N'样品行数已变化', 1;

        -- 只软删第二次保存产生的两条全空占位，任一格有内容就整笔回滚。
        UPDATE dbo.rd_sample_ext_detail SET asp_cancel='Y',asp_time2=SYSDATETIME(),asp_user2=N'system'
        WHERE 单据编号=@new AND id IN (24,25) AND asp_cancel='N' AND asp_user1=@user AND asp_time2 IS NULL
          AND 产品整体规格 IS NULL AND 炭棒规格 IS NULL AND 样品数量 IS NULL AND 组装要求 IS NULL
          AND 产品功能 IS NULL AND 背景 IS NULL AND 性能要求 IS NULL AND 配方及工艺要求 IS NULL;
        IF @@ROWCOUNT<>2 THROW 51006, N'占位行已被编辑', 1;
        UPDATE dbo.rd_sample_ext_detail SET 单据编号=@new,asp_time2=SYSDATETIME(),asp_user2=N'system'
        WHERE 单据编号=@old AND id IN (22,23) AND asp_cancel='N' AND asp_user1=@user AND asp_time2 IS NULL
          AND LEN(产品整体规格)=9 AND LEN(样品数量)>0 AND LEN(炭棒规格)>0
          AND asp_time1>='20261214 18:37:57' AND asp_time1<'20261214 18:37:58';
        SET @moved=@@ROWCOUNT;
        IF @moved<>2 THROW 51007, N'原样品行不吻合', 1;
        -- 新旧号各有一条从未送审的空白状态，保留现号状态及原号池、原操作日志。
        DELETE FROM dbo.yj_doc_status WHERE panel_code=@ext AND doc_no=@old AND saved='N' AND pending='N';
        IF @@ROWCOUNT<>1 THROW 51008, N'旧号状态异常', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.s_allno WITH (UPDLOCK,HOLDLOCK) WHERE dh=@new)
            INSERT INTO dbo.s_allno(comm,dh,lb,ny,asp_user1,asp_time1,asp_cancel)
            VALUES ('0',@new,'SPW','2026-12',N'system',SYSDATETIME(),'N');
    END;

    -- 12 月 9 日审批表重建事故。仅凭原状态和独立的提交操作日志双重取证恢复缺失的第一节点。
    SELECT @at=pending_at,@user=pending_by FROM dbo.yj_doc_status WITH (UPDLOCK,HOLDLOCK)
    WHERE panel_code=@qc AND doc_no=@ij AND pending='Y' AND approve_node=1
      AND pending_at='2026-12-09T10:15:10.093' AND shr IS NULL AND canceled='N' AND archived='N'
      AND ISNULL(stopped,'N')='N' AND ISNULL(deleting,'N')='N';
    IF @at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.yj_form_approval WITH (UPDLOCK,HOLDLOCK)
                                      WHERE panel_code=@qc AND form_no=@ij)
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.qc_insp WITH (UPDLOCK,HOLDLOCK)
                       WHERE 单据编号=@ij AND ISNULL(asp_cancel,'N')<>'Y')
           OR NOT EXISTS (SELECT 1 FROM dbo.yj_usage_log WHERE id=248581 AND doc_no=@ij AND user_name=@user
              AND panel_name=N'来料检验单' AND action_name=N'提交审批' AND ABS(DATEDIFF_BIG(millisecond,@at,created_at))<1000)
            THROW 51009, N'检验单或提交日志不吻合', 1;
        INSERT INTO dbo.yj_form_approval(panel_code,form_no,action,result,node_no,operator,opinion,self_audit,create_time)
        VALUES (@qc,@ij,'SUBMIT','PENDING',1,@user,N'系统补录原提交记录，依据操作日志 248581',NULL,@at);
        SET @trail=@@ROWCOUNT;
        IF @trail<>1 THROW 51010, N'提交记录未恢复', 1;
    END;
    COMMIT;
    SELECT DB_NAME() AS ledger,@moved AS sample_rows,@trail AS submissions;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    THROW;
END CATCH;
