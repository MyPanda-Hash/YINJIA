SET NOCOUNT ON;
SELECT N'【账号/角色】' AS k, u.username, u.real_name, u.is_admin, r.role_name
FROM dbo.yj_user u LEFT JOIN dbo.yj_role r ON r.id = u.role_id
WHERE u.username IN (N'cyx', N'fm', N'hyl', N'jxg', N'admin');

SELECT N'【检验数据记录作废/删除留痕】' AS k, r.单据编号, r.来料检验单号, r.asp_cancel,
       r.asp_user1 AS 建单人, r.asp_time1 AS 建单时间, r.asp_user2 AS 最后写人, r.asp_time2 AS 最后写时间,
       s.cancel_by, s.cancel_at, s.update_at
FROM dbo.qc_insp_rec r
LEFT JOIN dbo.yj_doc_status s ON s.panel_code = N'QC_INSP_REC' AND s.doc_no = r.单据编号
WHERE r.单据编号 IN (N'JYSJ-2026-11-0013', N'JYSJ-2026-11-0011', N'JYSJ-2026-11-0029')
ORDER BY r.单据编号;
