SET NOCOUNT ON;
SET XACT_ABORT ON;
/*
  2026-12-15 · 补录 2026-12-09 审批留痕表被重放删表期间丢失的「提交审批」行。

  背景:tools/archive/_approval-trail-recover-20261209/README.md
    - 生产库 yj_form_approval 在 2026-12-09 13:32:21 被整链重放 DROP/重建;
    - 2026-12-08 21:03:23 ~ 2026-12-09 13:32:21 之间产生的审批留痕无法从备份找回;
    - 但 yj_doc_status 的 pending/pending_by/pending_at 仍在。

  处理对象(只此一类):
    - yj_doc_status.pending='Y' 且未作废;
    - pending_at 落在上面那个不可恢复窗口内;
    - 有提交人 pending_by、提交时间 pending_at;
    - yj_form_approval 里该 (panel_code, form_no) 一条记录都没有。
  已有任何留痕的单据一律不动;重复执行不会重复插入(幂等)。
*/
IF OBJECT_ID('dbo.yj_form_approval') IS NULL
    THROW 50001, N'yj_form_approval 不存在:先确认执行的是正确的账套', 1;
IF COL_LENGTH('dbo.yj_form_approval', 'self_audit') IS NULL
    THROW 50002, N'yj_form_approval 缺 self_audit 列:先跑 tools/migrate-form-approval-self-audit-20261028.sql', 1;

DECLARE @from datetime = '2026-12-08 21:03:23';
DECLARE @to   datetime = '2026-12-09 13:32:21';

BEGIN TRAN;

INSERT INTO dbo.yj_form_approval
    (panel_code, form_no, action, result, node_no, operator, opinion, self_audit, create_time)
SELECT
    s.panel_code,
    s.doc_no,
    'SUBMIT',
    'PENDING',
    1,
    s.pending_by,
    N'系统补录原提交记录（2026-12-09 审批留痕表被重放删表，按单据状态补齐）',
    NULL,
    s.pending_at
FROM dbo.yj_doc_status s
WHERE s.pending = 'Y'
  AND ISNULL(s.canceled, 'N') <> 'Y'
  AND ISNULL(LTRIM(RTRIM(s.pending_by)), '') <> ''
  AND s.pending_at IS NOT NULL
  AND s.pending_at >= @from
  AND s.pending_at < @to
  AND NOT EXISTS (
      SELECT 1
        FROM dbo.yj_form_approval a
       WHERE a.panel_code = s.panel_code
         AND a.form_no = s.doc_no
  );

DECLARE @ins int = @@ROWCOUNT;
PRINT 'SUBMIT_ROWS_INSERTED=' + CAST(@ins AS varchar(20));

-- 仍处于「审批中但没有任何审批留痕」的窗口内单据:正常应为 0 行
SELECT s.panel_code, s.doc_no, s.pending_by, CONVERT(varchar(19), s.pending_at, 120) AS pending_at
  FROM dbo.yj_doc_status s
 WHERE s.pending = 'Y'
   AND ISNULL(s.canceled, 'N') <> 'Y'
   AND s.pending_at IS NOT NULL
   AND s.pending_at >= @from
   AND s.pending_at < @to
   AND NOT EXISTS (
       SELECT 1 FROM dbo.yj_form_approval a
        WHERE a.panel_code = s.panel_code AND a.form_no = s.doc_no
   );

COMMIT;
