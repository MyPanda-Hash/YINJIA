"""仅清理 2026-12-17 已逐张核对的正式服清单。默认仅构建事务演练。"""
import hashlib
import re
from _scope import ROOT, init, heads, related, DOCS, refs

EXPECTED = {
    "bl_purchase_in":848,"bl_finish_in":766,"bl_other_in":629,"bl_sale_out":1104,
    "bl_material_out":2252,"bl_other_out":114,"inh":2243,"outh":3367,
    "yj_message":3038,"yj_form_approval":4266,"yj_doc_status":1685,
}
HEADS = {1:312,2:197,3:109,5:412,6:577,7:79}
LINKS = [
    ("plang","ll_no2",34,6), ("plang_pc","ll_no2",3,6),
    ("scjl","post_no",3,2), ("plang","rk_no",1,2), ("plang_pc","rk_no",1,2),
]


def cost():
    # 使用现役移动加权计算，仅移除本次流水的成本行并更新剩余行中金额有变的部分。
    src=(ROOT/"backend/src/main/java/com/yinjia/mes/service/InvCostService.java").read_text(encoding="utf8")
    parts=[]
    for key in ("STEP_S_INTO","STEP_S_INDEX","STEP_REC_TO_TEMP","STEP_INSERT"):
        body=re.search(r"private static final String "+key+r"\s*=\s*(.*?);",src,re.S)[1]
        parts.append("".join(re.findall(r'"([^"]*)"',body)).replace("%WHERE%",""))
    parts[-1]=parts[-1].replace("INSERT INTO dbo.inv_cost_ledger","INSERT INTO #newcost")
    sql=";\n".join(parts)+";"
    assert "INTO #newcost" in sql and "DELETE" not in sql and "UPDATE" not in sql
    return """
    SELECT TOP 0 * INTO #newcost FROM dbo.inv_cost_ledger;
    """+sql+"""
    IF (SELECT COUNT(*) FROM #s)<>(SELECT COUNT(*) FROM #newcost)
        OR (SELECT COUNT(*) FROM #s)<>@oldRows-5603
        THROW 51007,'cost recalculation incomplete',1;
    DELETE t FROM dbo.inv_cost_ledger t JOIN #removed m ON t.src=m.src AND t.rid=m.rid
       AND t.存货编码=m.存货编码 AND t.批号=m.批号 AND t.仓库键=m.仓库键;
    IF @@ROWCOUNT<>5603 THROW 51008,'cost delete mismatch',1;
    UPDATE t SET 结存数量=n.结存数量,移动加权单价=n.移动加权单价,结存金额=n.结存金额,
       发出成本金额=n.发出成本金额,重算时间=n.重算时间
    FROM dbo.inv_cost_ledger t JOIN #newcost n ON n.src=t.src AND n.rid=t.rid
      AND n.存货编码=t.存货编码 AND n.批号=t.批号 AND n.仓库键=t.仓库键
    WHERE EXISTS(SELECT t.结存数量,t.移动加权单价,t.结存金额,t.发出成本金额
                 EXCEPT SELECT n.结存数量,n.移动加权单价,n.结存金额,n.发出成本金额);
    DECLARE @repriced int=@@ROWCOUNT;
    IF EXISTS(SELECT src,rid,仓库键,存货编码,批号,单据日期,收入数量,发出数量,收入金额,结存数量,移动加权单价,结存金额,发出成本金额 FROM #newcost
      EXCEPT SELECT src,rid,仓库键,存货编码,批号,单据日期,收入数量,发出数量,收入金额,结存数量,移动加权单价,结存金额,发出成本金额 FROM dbo.inv_cost_ledger)
      OR (SELECT COUNT(*) FROM dbo.inv_cost_ledger)<>@oldRows-5603 THROW 51009,'cost result mismatch',1;
    """


def assertions():
    # 头、清单、活动明细和流水逐号对应，非目标软删除行也计入删除行数守卫。
    lines=" UNION ALL ".join(f"SELECT {num} src,单据编号 no FROM dbo.bl_{h} WHERE ISNULL(asp_cancel,'N')<>'Y'" for h,num in DOCS.items())
    return """
    IF EXISTS(SELECT 1 FROM #scope s LEFT JOIN #heads t ON t.pc=s.pc AND t.no=s.no AND t.hid=s.hid
      WHERE t.hid IS NULL OR t.soft='Y' OR t.canceled='Y'
        OR (s.rm=1 AND (ISNULL(t.who,'')<>s.who OR t.stamp IS NULL OR t.stamp<>s.stamp OR t.dt<>s.dt
        OR ISNULL(t.ext,'')<>s.ext OR ISNULL(t.erp,'')<>s.erp OR ISNULL(t.shr,'')<>s.shr
        OR (s.kind=N'金蝶旧批' AND (ISNULL(t.sent,'')<>N'是' OR s.erp<>s.no)))))
      OR (SELECT COUNT(*) FROM #heads h JOIN #d d ON h.pc=d.pc AND h.no=d.no)<>1686
      THROW 51003,'head or approval changed',1;
    IF EXISTS(SELECT 1 FROM #d d LEFT JOIN
     (SELECT src,no,COUNT(*) n FROM ("""+lines+""") l GROUP BY src,no) l ON l.src=d.src AND l.no=d.no
     WHERE ISNULL(l.n,0)<>d.lines) THROW 51004,'line mismatch',1;
    SELECT v.src,v.rid,v.存货编码,v.批号,v.仓库键,d.no INTO #removed FROM v_stock_movement v JOIN #d d ON d.no=v.单据编号 AND d.src=v.src;
    CREATE UNIQUE CLUSTERED INDEX IX_removed ON #removed(src,rid,存货编码,批号);
    DECLARE @oldRows int=(SELECT COUNT(*) FROM dbo.inv_cost_ledger);
    IF @oldRows<>(SELECT COUNT(*) FROM v_stock_movement) OR (SELECT COUNT(*) FROM #removed)<>5603
      OR EXISTS(SELECT 1 FROM #d d LEFT JOIN (SELECT no,COUNT(*) n FROM #removed GROUP BY no) m ON m.no=d.no
       WHERE ISNULL(m.n,0)<>d.flows) THROW 51005,'movement mismatch',1;
    IF EXISTS(SELECT 1 FROM #d d LEFT JOIN (SELECT panel_code,form_no,COUNT(*) n FROM yj_form_approval
       GROUP BY panel_code,form_no) a ON a.panel_code=d.pc AND a.form_no=d.no WHERE ISNULL(a.n,0)<>d.events)
       THROW 51006,'approval mismatch',1;
    IF EXISTS(SELECT 1 FROM bd_finish_in h JOIN yj_doc_status s ON s.panel_code='FINISH_IN' AND s.doc_no=h.单据编号
     WHERE h.加工单号='GD-2026-10-0221' AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
      AND NULLIF(s.shr,'') IS NOT NULL AND h.单据编号<>'CPRK-20261014-00005')
      THROW 51010,'additional receipt',1;
    SELECT p.id,p.ja,p.rk_no,p.ll_no2,p.rk_sl,p.pl_no INTO #beforeWO FROM dbo.plang p WHERE
       EXISTS(SELECT 1 FROM #d d WHERE p.rk_no=d.no OR p.ll_no2=d.no);
    """


def mutate():
    parts=[]
    for tbl,col,n,src in LINKS:
        change=col+"=NULL"+(",rk_sl=0,ja='N'" if col=="rk_no" else "")
        guard=" AND t.rk_sl=100 AND t.pl_no='GD-2026-10-0221' AND t.pl_xc=1" if col=="rk_no" else ""
        parts.append(f"""UPDATE t SET {change} FROM dbo.{tbl} t JOIN #d d ON t.{col}=d.no
         WHERE d.src={src} AND t.asp_cancel='Y'{guard};
         IF @@ROWCOUNT<>{n} THROW 51011,'{tbl}.{col} mismatch',1;""")
    for tbl,cond in related().items():
        name=tbl.split(":")[0]
        if tbl not in EXPECTED:
            parts.append(f"IF EXISTS(SELECT 1 FROM dbo.{name} t JOIN #d d ON {cond}) THROW 51012,'{tbl} found',1;")
        else:
            filt=" WHERE t.消息码 IN ('APPROVAL_SUBMITTED','APPROVAL_APPROVED')" if tbl=="yj_message" else ""
            parts.append(f"""DELETE t FROM dbo.{name} t JOIN #d d ON {cond}{filt};
            IF @@ROWCOUNT<>{EXPECTED[tbl]} THROW 51013,'{name} delete mismatch',1;""")
    for h,num in DOCS.items():
        parts.append(f"""DELETE t FROM dbo.bd_{h} t JOIN #d d ON d.hid=t.id AND d.no=t.单据编号 AND d.src={num};
           IF @@ROWCOUNT<>{HEADS[num]} THROW 51014,'bd_{h} mismatch',1;""")
    return "\n".join(parts)


def residual():
    tests=[f"SELECT '{k}' tag,COUNT(*) n FROM dbo.{k.split(':')[0]} t JOIN #d d ON {cond}"
           for k,cond in related().items()]
    tests += [f"SELECT 'bd_{h}',COUNT(*) FROM dbo.bd_{h} t JOIN #d d ON t.单据编号=d.no AND d.src={n}" for h,n in DOCS.items()]
    tests += refs()
    return "SELECT * INTO #leftover FROM ("+" UNION ALL ".join(tests)+") z WHERE n>0;\n"


def audit():
    return """
    SELECT s.pc,s.kind,COUNT(*) planned,COUNT(h.hid) present,
      SUM(CASE WHEN h.hid IS NOT NULL AND ISNULL(h.soft,'N')<>'Y' AND ISNULL(h.canceled,'N')<>'Y' THEN 1 ELSE 0 END) active
     FROM #scope s LEFT JOIN #heads h ON s.no=h.no AND s.pc=h.pc AND s.hid=h.hid GROUP BY s.pc,s.kind FOR JSON PATH;
    SELECT pc,COUNT(*) n,SUM(CASE WHEN soft='Y' OR canceled='Y' THEN 0 ELSE 1 END) active FROM #heads GROUP BY pc FOR JSON PATH;
    SELECT * FROM #leftover FOR JSON PATH;
    SELECT SYSDATETIME() ts,DB_NAME() db,(SELECT COUNT(*) FROM inv_cost_ledger) cost,
     (SELECT COUNT(*) FROM v_stock_movement) movements,(SELECT COUNT(*) FROM kucun) stockRows,
     (SELECT COUNT(*) FROM yj_schema_log) migrations,(SELECT COUNT(*) FROM yj_panel) panels,
     (SELECT COUNT(*) FROM inh WHERE src=0) openings,
     (SELECT COUNT(*) FROM outh WHERE 单据编号 IN ('LL2610220001','LL2610220002','LL2610220003','LL2610220004') AND ISNULL(asp_cancel,'N')<>'Y') loose
     FOR JSON PATH;
    SELECT TOP 2 开始时间 started,结束时间 ended,状态 result FROM erp_stock_sync_log ORDER BY id DESC FOR JSON PATH;
    """


def change(commit=False):
    return init()+"""
    SET DEADLOCK_PRIORITY LOW;
    SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
    BEGIN TRY
    BEGIN TRANSACTION;
    """+heads()+assertions()+mutate()+cost()+residual()+"""
    IF EXISTS(SELECT 1 FROM #leftover) THROW 51015,'unexpected related rows',1;
    SELECT p.pl_no,b.ja oldJA,p.ja newJA,b.rk_sl oldQty,p.rk_sl newQty INTO #diff
      FROM #beforeWO b JOIN plang p ON p.id=b.id WHERE ISNULL(p.ja,'')<>ISNULL(b.ja,'') OR p.rk_sl<>b.rk_sl;
    SELECT * INTO #oldHeads FROM #heads WHERE NOT EXISTS(SELECT 1 FROM #d d WHERE d.no=#heads.no AND d.pc=#heads.pc);
    """+heads().replace("#heads","#after")+"""
    IF EXISTS(SELECT * FROM #oldHeads EXCEPT SELECT * FROM #after) OR EXISTS(SELECT * FROM #after EXCEPT SELECT * FROM #oldHeads)
      OR (SELECT COUNT(*) FROM #heads)-(SELECT COUNT(*) FROM #after)<>1686
      THROW 51016,'unrelated documents changed',1;
    SELECT @oldRows oldCost,@repriced repriced,(SELECT COUNT(*) FROM #newcost) newCost,
      (SELECT COUNT(*) FROM #beforeWO) workOrderRows,(SELECT COUNT(*) FROM #after) remainingHeads FOR JSON PATH;
    SELECT * FROM #diff FOR JSON PATH;
    """+("COMMIT;" if commit else "ROLLBACK;")+"""
    END TRY BEGIN CATCH
      IF @@TRANCOUNT>0 ROLLBACK;
      THROW;
    END CATCH;
    SELECT SYSDATETIME() ts,@@TRANCOUNT openTransactions FOR JSON PATH;"""
