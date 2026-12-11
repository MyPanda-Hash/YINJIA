/* ============================================================================
   清理「挂靠单据已作废」的待检验目录死行(2026-12-11)

   背景(现场报障 IJ-2026-12-0003):
     检验单被删(草稿删除=作废)后,它自动生成的检验数据记录还活着 ⇒ 待检验目录那一行
     既「完成检验」被拒(关联检验单已作废),又「删除记录」被守卫拒(记录还算挂靠) ⇒ 死行。

   本轮口径(用户确认):
     · 检验单 / 检验数据记录 **互不连坐**,两张都保留(记录里有已审核的质量数据,删它是人的决定);
     · 界面改成"行上红标 + 人话原因(哪张单、何时、谁作废的)",「完成检验」弹原因,
       「删除记录」放行 —— 见 QcCatalogService.deadLinksOf / assertNoLinkedDocs;
     · 本脚本只做**一次性存量清理**:把「已被同物料同批次另一行完成检验替代」的重复死行关掉。

   为什么只清"被替代"的行(生产库现有 4 行里只命中 2 行):
     · 85/86:IJ-2026-12-0003 作废,但同批 20261203 的 87/88 已在 IJ-2026-12-0004 下完成检验 ⇒ 重复,可关;
     · 84  :IJ-2026-12-0001 作废后该批(英克瑞斯 20261201)**再没验过、也没入库** ⇒ 留着让人看见"还没验完";
     · 74  :报告 JYSJ-2026-11-0012 作废、检验单已审核 ⇒ 唯一且缺报告 ⇒ 留着让人看见"报告没了"。
   要连 84/74 一起关,单独跑一条带 id 的 UPDATE 即可(本脚本不替业务做这个决定)。

   判据(全部满足才关):
     ① 目录行未作废、未「已完成检验」;
     ② 检验单 或 检验数据记录 **任一侧**已作废(yj_doc_status.canceled='Y');
     ③ 同物料编码 + 同批次号 另有**未作废且已完成检验**的目录行(即这张已被替代)。

   幂等:关过的行 asp_cancel='Y',不再命中;重复执行 0 行。
   两账套都执行;只写 asp_cancel/asp_user2/asp_time2,不动单据、不动检验数据记录。
   ============================================================================ */
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRAN;

    DECLARE @target TABLE (id int PRIMARY KEY);

    INSERT INTO @target (id)
    SELECT d.id
      FROM dbo.qc_catalog_detail d
     WHERE ISNULL(d.asp_cancel, 'N') <> 'Y'
       AND ISNULL(d.检验状态, N'') <> N'已完成检验'
       AND (
             EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                      WHERE s.panel_code = N'QC_INSP'
                        AND s.doc_no = d.检验单号
                        AND ISNULL(s.canceled, 'N') = 'Y')
          OR EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                      WHERE s.panel_code = N'QC_INSP_REC'
                        AND s.doc_no = d.检验数据记录单号
                        AND ISNULL(s.canceled, 'N') = 'Y')
           )
       AND EXISTS (SELECT 1 FROM dbo.qc_catalog_detail k
                    WHERE ISNULL(k.asp_cancel, 'N') <> 'Y'
                      AND ISNULL(k.检验状态, N'') = N'已完成检验'
                      AND k.id <> d.id
                      AND ISNULL(k.物料编码, N'') = ISNULL(d.物料编码, N'')
                      AND ISNULL(k.批次号, N'') = ISNULL(d.批次号, N''));

    DECLARE @hit int = (SELECT COUNT(*) FROM @target);
    PRINT '[qc-deadlink] 命中重复死行 = ' + CAST(@hit AS varchar(10));

    IF @hit > 0
    BEGIN
        UPDATE d
           SET d.asp_cancel = 'Y',
               d.asp_user2 = N'migrate-qc-deadlink-20261211',
               d.asp_time2 = SYSDATETIME()
          FROM dbo.qc_catalog_detail d
          JOIN @target t ON t.id = d.id
         WHERE ISNULL(d.asp_cancel, 'N') <> 'Y';

        PRINT '[qc-deadlink] 已关闭目录行 = ' + CAST(@@ROWCOUNT AS varchar(10));
    END

    /* 自检:本次要关的行必须真的都关了(否则说明并发改动,回滚) */
    IF EXISTS (SELECT 1 FROM @target t
                JOIN dbo.qc_catalog_detail d ON d.id = t.id
               WHERE ISNULL(d.asp_cancel, 'N') <> 'Y')
        RAISERROR('[qc-deadlink] 自检失败:仍有命中行未关闭,已回滚', 16, 1);

    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH;

/* 执行后核对:本批死行(应只剩"未被替代"的两类,留给业务决定) */
SELECT d.id,
       d.物料编码,
       d.批次号,
       d.检验单号,
       d.检验数据记录单号,
       d.检验状态,
       CASE WHEN ISNULL(d.asp_cancel, 'N') = 'Y' THEN N'已关闭' ELSE N'保留' END AS 处理结果
  FROM dbo.qc_catalog_detail d
 WHERE ISNULL(d.asp_cancel, 'N') <> 'Y'
   AND ISNULL(d.检验状态, N'') <> N'已完成检验'
   AND (
         EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                  WHERE s.panel_code = N'QC_INSP' AND s.doc_no = d.检验单号 AND ISNULL(s.canceled, 'N') = 'Y')
      OR EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                  WHERE s.panel_code = N'QC_INSP_REC' AND s.doc_no = d.检验数据记录单号 AND ISNULL(s.canceled, 'N') = 'Y')
       )
 ORDER BY d.id;
