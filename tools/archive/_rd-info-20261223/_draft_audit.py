"""只读盘点正式账套的研发草稿。仅输出汇总，关键字段为空不能作为删单依据。"""
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / "tools/archive/_sample-qc-20261214"))
from _check import server, query


def audit(session, panel, table, detail, labels):
    # 按面板元数据解析三个复用字段，输出只使用 ASCII，避免远程终端编码差异。
    predicates = []
    for label in labels:
        raw = query(session, "HSDZ_MES", f"""
            SELECT DISTINCT CONVERT(varchar(256),CONVERT(varbinary(128),CONVERT(nvarchar(64),col_name)),2)
            FROM yj_field WHERE panel_code='{panel}' AND label=N'{label}' AND col_name IS NOT NULL
        """).strip()
        col = bytes.fromhex(raw).decode("utf-16-le")
        if not col.isidentifier():
            raise ValueError(label)
        predicates.append(f"NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(max),h.[{col}]))),'') IS NULL")
    current = query(session, "HSDZ_MES", f"""
    ;WITH docs AS (
        SELECT h.单据编号 no,h.asp_time1 created,h.asp_user1 creator,
          CASE WHEN s.modify_state='Y' THEN 'modify' ELSE 'draft' END stage,
          CASE WHEN s.modify_state='Y' THEN s.modify_req_by
               ELSE COALESCE(NULLIF(RTRIM(a.operator),''),h.asp_user1) END editor,
          ISNULL(s.saved,'-') saved,
          CASE WHEN {' AND '.join(predicates)} THEN 1 ELSE 0 END blank,
          CASE WHEN EXISTS(SELECT 1 FROM {detail} d WHERE d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y')
            OR EXISTS(SELECT 1 FROM yj_attachment f WHERE f.panel_code='{panel}' AND f.doc_no=h.单据编号)
            OR EXISTS(SELECT 1 FROM yj_form_approval t WHERE t.panel_code='{panel}' AND t.form_no=h.单据编号)
            THEN 1 ELSE 0 END has_related
        FROM {table} h LEFT JOIN yj_doc_status s ON s.panel_code='{panel}' AND s.doc_no=h.单据编号
        OUTER APPLY (SELECT TOP 1 operator FROM yj_form_approval
          WHERE panel_code='{panel}' AND form_no=h.单据编号 AND action='SUBMIT' ORDER BY id DESC) a
        WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(s.stopped,'N')<>'Y'
          AND ISNULL(s.deleting,'N')<>'Y' AND ISNULL(s.pending,'N')<>'Y' AND ISNULL(s.modify_state,'')<>'R'
          AND ISNULL(s.erp_close_state,'') NOT IN ('H','D','Z')
          AND (s.modify_state='Y' OR (ISNULL(s.effective,'N')<>'Y' AND ISNULL(s.archived,'N')<>'Y'
              AND ISNULL(s.erp_close_state,'')<>'S' AND s.shr IS NULL))
    )
    SELECT '{panel}',stage,saved,blank,has_related,COUNT(*),COUNT(DISTINCT creator),
      SUM(CASE WHEN created<DATEADD(day,-1,GETDATE()) THEN 1 ELSE 0 END),
      SUM(CASE WHEN created>='20261223 11:05:33' THEN 1 ELSE 0 END),
      SUM(CASE WHEN editor<>creator THEN 1 ELSE 0 END),SUM(CASE WHEN u.username IS NULL THEN 1 ELSE 0 END),
      CONVERT(varchar(19),MIN(created),120),CONVERT(varchar(19),MAX(created),120),
      CASE WHEN COUNT(*)=1 THEN MIN(no) END
    FROM docs LEFT JOIN yj_user u ON u.username=docs.editor AND ISNULL(u.enabled,'1')='1' AND ISNULL(u.asp_cancel,'N')<>'Y'
    GROUP BY stage,saved,blank,has_related ORDER BY stage,saved,blank,has_related;
    """)
    history = query(session, "HSDZ_MES", f"""
    SELECT '{panel}','submit-history',COUNT(DISTINCT h.单据编号),
      COUNT(DISTINCT CASE WHEN h.asp_user1<>a.operator THEN h.单据编号 END),
      COUNT(DISTINCT CASE WHEN h.asp_user1<>a.operator AND h.asp_time1>='20261223 11:05:33' THEN h.单据编号 END)
    FROM {table} h JOIN yj_form_approval a ON a.panel_code='{panel}' AND a.form_no=h.单据编号 AND a.action='SUBMIT';
    SELECT '{panel}','since-release',COUNT(*),
      SUM(CASE WHEN h.asp_cancel='Y' OR s.canceled='Y' THEN 1 ELSE 0 END),
      SUM(CASE WHEN (h.asp_cancel='Y' OR s.canceled='Y') AND {' AND '.join(predicates)} THEN 1 ELSE 0 END)
    FROM {table} h LEFT JOIN yj_doc_status s ON s.panel_code='{panel}' AND s.doc_no=h.单据编号
    WHERE h.asp_time1>='20261223 11:05:33';
    """)
    return current + "\n" + history


if __name__ == "__main__":
    session = server()
    out = root / "_scratch/rd-draft-audit.log"
    out.parent.mkdir(exist_ok=True)
    with out.open("w", encoding="utf8") as log:
        print(query(session, "HSDZ_MES", "SELECT CONVERT(varchar(19),GETDATE(),120)"), file=log)
        print("panel|stage|saved|blank|related|count|creators|older24h|sinceRelease|otherEditor|inactive|first|last|singleDoc", file=log)
        print("submit-history: submitted docs, different submitter ever, different on docs created since release", file=log)
        print("since-release: created, canceled, canceled with three blank fields", file=log)
        print(audit(session, "RD_PROD_INFO", "rd_prod_info_head", "rd_prod_info_detail",
                    ["产品编号", "产品名称", "客户名称"]), file=log)
        print(audit(session, "RD_APPROVAL", "rd_approval", "rd_approval_detail",
                    ["客户名", "立项背景", "文档编号"]), file=log)
        # 对照 ButtonService.initiatorUsersOf 的账号优先规则，只统计未作废的实施计划。
        print(query(session, "HSDZ_MES", """
        SELECT 'plan-total/creator-name-mismatch/latest-submitter-matches-paper/pending-P1-mismatch',
          COUNT(DISTINCT p.单据编号),
          COUNT(DISTINCT CASE WHEN u.real_name<>h.申请立项人 THEN p.单据编号 END),
          COUNT(DISTINCT CASE WHEN u.real_name<>h.申请立项人 AND sub.real_name=h.申请立项人 THEN p.单据编号 END),
          COUNT(DISTINCT CASE WHEN u.real_name<>h.申请立项人 AND t.state='P1' THEN p.单据编号 END)
        FROM rd_plan p JOIN rd_approval h ON p.文档编号=h.文档编号
        JOIN yj_user u ON u.username=h.asp_user1 AND ISNULL(u.enabled,'1')='1'
        OUTER APPLY (SELECT TOP 1 operator FROM yj_form_approval
          WHERE panel_code='RD_APPROVAL' AND form_no=h.单据编号 AND action='SUBMIT' ORDER BY id DESC) a
        LEFT JOIN yj_user sub ON sub.username=a.operator
        LEFT JOIN yj_plan_term t ON t.panel_code='RD_PLAN' AND t.doc_no=p.单据编号
        LEFT JOIN yj_doc_status s ON s.panel_code='RD_PLAN' AND s.doc_no=p.单据编号
        LEFT JOIN yj_doc_status r ON r.panel_code='RD_APPROVAL' AND r.doc_no=h.单据编号
        WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(h.asp_cancel,'N')<>'Y'
          AND ISNULL(s.canceled,'N')<>'Y' AND ISNULL(r.canceled,'N')<>'Y'
          AND NULLIF(RTRIM(h.文档编号),'') IS NOT NULL AND NULLIF(RTRIM(h.申请立项人),'') IS NOT NULL;
        """), file=log)
