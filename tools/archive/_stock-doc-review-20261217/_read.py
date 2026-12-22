"""服务器正式账套库存单据只读取证。复用项目 WinRM 连接，结果仅留本机。"""
from pathlib import Path
import base64
import gzip
import json
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _check import server

OUT = ROOT / "_scratch" / "stock-doc-review-20261217"
HEADS = "material_out purchase_in finish_in sale_out other_in other_out material_ret sale_in transfer stocktake".split()

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    s = server()
    def read(name, sql):
        # SQL Server 原生 JSON 以 UTF-8 压缩回传，避免 sqlcmd 代码页损坏中文。
        ps = r"""$ErrorActionPreference='Stop'
$c=New-Object System.Data.SqlClient.SqlConnection 'Server=localhost;Database=HSDZ_MES;Integrated Security=true;ApplicationIntent=ReadOnly'
$c.Open()
try {
$q=$c.CreateCommand()
$q.CommandText=@'
SET LOCK_TIMEOUT 5000;
IF DB_NAME() <> 'HSDZ_MES' THROW 51000,'wrong db',1;
""" + sql + """
'@
$r=$q.ExecuteReader()
do {
$buf=New-Object IO.MemoryStream
$zip=New-Object IO.Compression.GzipStream($buf,[IO.Compression.CompressionMode]::Compress)
$hasRows=$false
while($r.Read()) {
  $hasRows=$true
  $bytes=[Text.Encoding]::UTF8.GetBytes($r.GetString(0))
  $zip.Write($bytes,0,$bytes.Length)
}
$zip.Dispose()
if($hasRows){[Convert]::ToBase64String($buf.ToArray())}else{'EMPTY'}
} while ($r.NextResult())
} finally {$c.Dispose()}"""
        raw = s.ps(ps, check=True)[1]
        sets = [[] if x == "EMPTY" else json.loads(gzip.decompress(base64.b64decode(x)))
                for x in raw.splitlines() if x.strip()]
        (OUT / (name + ".json")).write_text(json.dumps(sets, ensure_ascii=False), encoding="utf-8")
        return sets
    if sys.argv[1:] == ["--xwr-001"]:
        read("xwr-001", """DECLARE @m nvarchar(60)=N'YJ-XWR-001';
        SELECT GETDATE() 查询时间,仓库,仓库编码,批号,现存量 FROM dbo.v_stock_pick
          WHERE 存货编码=@m FOR JSON PATH;
        SELECT 同步时间,仓库名称,批号,金蝶数量,处理方式 FROM dbo.erp_stock_snapshot
          WHERE 物料编码=@m FOR JSON PATH;
        SELECT l.单据编号,l.仓库,l.批号,l.数量,h.asp_cancel 头废,l.asp_cancel 行废,
          r.asp_cancel 轮废,s.已审,s.单废,s.作废时间,
          CASE WHEN h.单据编号 IS NOT NULL AND ISNULL(h.asp_cancel,'N')<>'Y'
            AND ISNULL(l.asp_cancel,'N')<>'Y' AND l.数量>0 AND s.已审=0
            THEN l.数量 ELSE 0 END 占用
          FROM dbo.bl_material_out l LEFT JOIN dbo.bd_material_out h ON h.单据编号=l.单据编号
          LEFT JOIN dbo.wo_pick_round r ON r.领料单号=l.单据编号
          CROSS APPLY (SELECT COUNT(NULLIF(shr,'')) 已审,MAX(canceled) 单废,MAX(cancel_at) 作废时间
            FROM dbo.yj_doc_status WHERE panel_code='MATERIAL_OUT' AND doc_no=l.单据编号) s
          WHERE l.材料编码=@m ORDER BY l.单据编号 DESC FOR JSON PATH;
        SELECT d.id,r.轮次,r.领料单号,r.提交时间,r.asp_cancel,r.asp_time2
          FROM dbo.wo_pick_doc d JOIN dbo.wo_pick_round r ON r.台账id=d.id
          WHERE d.工单号='GD-2026-12-0008' AND d.工单行号=1 ORDER BY r.id FOR JSON PATH;""")
        sys.exit(0)
    read("extras", """SELECT o.单据编号 ll,h.单据编号 rk,
      CASE WHEN i.物料编码=o.物料编码 AND i.仓库编码=o.仓库编码
       AND ISNULL(i.批号,'')=ISNULL(o.批号,'') AND i.数量=o.数量 THEN 1 ELSE 0 END matched,
      CASE WHEN i.数量=o.数量 THEN 1 ELSE 0 END qty,
      i.单据日期 inDate,o.单据日期 outDate,i.asp_user1 inUser,o.asp_user1 outUser
      FROM bd_other_in h JOIN inh i ON i.单据编号=h.单据编号 AND i.src=3 AND ISNULL(i.asp_cancel,'N')<>'Y'
      JOIN outh o ON h.备注=N'配平:等量对冲生产领料补录('+o.单据编号+N')'
      AND o.src=6 AND ISNULL(o.asp_cancel,'N')<>'Y'
      WHERE ISNULL(h.asp_cancel,'N')<>'Y' FOR JSON PATH;
      SELECT h.单据编号 doc,COUNT(*) refs FROM bd_material_out h JOIN plang p ON
      p.ll_no2 LIKE '%'+h.单据编号+'%' WHERE ISNULL(h.asp_cancel,'N')<>'Y' GROUP BY h.单据编号 FOR JSON PATH;
      SELECT o.单据编号 doc,o.单据日期 dt,o.asp_user1 u,o.asp_time1 t,COUNT(*) n
      FROM outh o WHERE o.单据编号 LIKE 'LL261022%' AND ISNULL(o.asp_cancel,'N')<>'Y'
      GROUP BY o.单据编号,o.单据日期,o.asp_user1,o.asp_time1 FOR JSON PATH;
      SELECT doc_no,panel_code,shr,shsj,canceled FROM yj_doc_status
      WHERE doc_no LIKE 'LL261022%' OR doc_no='TEST-SALE-001' FOR JSON PATH;
      SELECT COUNT(*) n FROM bl_sale_out t JOIN bl_sale_out x ON x.单据编号='XSCK-20260916-00002'
      AND x.存货编码=t.存货编码 WHERE t.单据编号='TEST-SALE-001' FOR JSON PATH;
      SELECT 单据编号 doc,MIN(单据日期) firstAt,MAX(单据日期) lastAt,COUNT(*) n,
       SUM(CASE WHEN asp_user1='admin' OR asp_user2='admin' THEN 1 ELSE 0 END) adminLines,
       SUM(CASE WHEN DATEPART(second,单据日期)=0 AND DATEPART(nanosecond,单据日期)=0 THEN 1 ELSE 0 END) roundLines
      FROM (SELECT 单据编号,单据日期,asp_user1,asp_user2 FROM inh WHERE src<>0 AND ISNULL(asp_cancel,'N')<>'Y'
       UNION ALL SELECT 单据编号,单据日期,asp_user1,asp_user2 FROM outh WHERE src<>0 AND ISNULL(asp_cancel,'N')<>'Y') f
      GROUP BY 单据编号 FOR JSON PATH""")
    if "--extras-only" in sys.argv:
        sys.exit(0)
    _, schema, panels, fields, _ = read("schema", """SELECT DB_NAME() db,SYSDATETIME() dt FOR JSON PATH;
    SELECT t.name tbl,c.name col,TYPE_NAME(c.user_type_id) typ
    FROM sys.tables t JOIN sys.columns c ON t.object_id=c.object_id
    WHERE t.name LIKE 'bd[_]%' OR t.name LIKE 'bl[_]%' OR t.name IN
    ('inh','outh','yj_doc_status','yj_form_approval','form_flow_link','wo_pick_doc','yj_panel','yj_field','yj_erp_push_log')
    ORDER BY t.name,c.column_id FOR JSON PATH;
    SELECT panel_code,head_table,line_table,code_col,date_col,panel_name FROM yj_panel
    WHERE head_table LIKE 'bd[_]%' FOR JSON PATH;
    SELECT panel_code,label,col_name FROM yj_field WHERE panel_code IN
    ('MATERIAL_OUT','PURCHASE_IN','FINISH_IN','SALE_OUT','OTHER_IN','OTHER_OUT','MATERIAL_RET','SALE_IN','TRANSFER','STOCKTAKE')
    FOR JSON PATH;
    SELECT name FROM sys.tables WHERE name LIKE '%erp%' OR name LIKE '%stock%' FOR JSON PATH""")
    for h in HEADS:
        pc = h.upper()
        p = next(p for p in panels if p["panel_code"] == pc)
        assert p["head_table"] == "bd_" + h and p["code_col"] == "单据编号" and p["date_col"] == "单据日期"
        assert all(f["label"] == f["col_name"] for f in fields if f["panel_code"] == pc
                   and f["label"] in ("单据编号", "单据日期", "转ERP操作人", "ERP单号", "是否已转ERP"))
        cols = [c["col"] for c in schema if c["tbl"] == "bd_" + h]
        extra = "".join(",b.[" + k + "]" for k in
                        "单据状态 创建人 创建时间 领用人 经手人 加工单号 来源单号 外部数据ID 金蝶审核时间 金蝶单据状态 单据状态_bill_status 审核时间_audit_time".split()
                        if k in cols)
        notes = ",".join("[" + c["col"] + "]" for c in schema
                         if c["tbl"] == "bl_" + h and c["col"] in ("备注", "明细备注", "批号"))
        meta, rows = read(h, f"""SELECT SYSDATETIME() dt,COUNT(*) n FROM bd_{h} FOR JSON PATH;
        SELECT b.id,b.单据编号,b.单据日期,b.asp_user1,b.asp_time1,b.asp_user2,b.asp_time2,b.asp_cancel,
        b.是否已转ERP,b.ERP单号,b.转ERP操作人,b.转ERP时间,b.审核人,b.审核时间,
        left(b.备注,100) note,d.shr,d.shsj,d.canceled,d.pending,d.saved,d.archived,d.stopped,
        d.cancel_by,d.deleting, l.n,l.lineAdmin,l.lineTest,l.lineUser,l.firstLine,a.events,a.adminOp,
        f.links {extra}
        FROM bd_{h} b LEFT JOIN yj_doc_status d ON d.panel_code='{pc}' AND d.doc_no=b.单据编号
        LEFT JOIN (SELECT 单据编号,COUNT(*) n,MIN(asp_user1) lineUser,MIN(asp_time1) firstLine,
         MAX(CASE WHEN asp_user1='admin' OR asp_user2='admin' THEN 1 END) lineAdmin,
         MAX(CASE WHEN v.val LIKE N'%测试%' OR v.val LIKE N'%演示%' OR v.val LIKE '%test%' OR v.val LIKE '%demo%' THEN LEFT(v.val,100) END) lineTest
         FROM bl_{h} CROSS APPLY (VALUES(CONCAT({notes},''))) v(val)
         WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 单据编号) l ON l.单据编号=b.单据编号
        LEFT JOIN (SELECT form_no,COUNT(*) events,MAX(CASE WHEN operator='admin' THEN 1 END) adminOp
         FROM yj_form_approval WHERE panel_code='{pc}' GROUP BY form_no) a ON a.form_no=b.单据编号
        LEFT JOIN (SELECT doc,COUNT(*) links FROM
         (SELECT source_form_no doc FROM form_flow_link WHERE source_panel_code='{pc}'
          UNION ALL SELECT target_form_no FROM form_flow_link WHERE target_panel_code='{pc}') x GROUP BY doc) f ON f.doc=b.单据编号
        ORDER BY b.id FOR JSON PATH""")
        assert meta[0]["n"] == len(rows)
    read("flows", """SELECT 单据编号,单据类型,src,COUNT(*) n,MIN(asp_user1) u,MIN(asp_time1) t
      FROM inh WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 单据编号,单据类型,src FOR JSON PATH;
      SELECT 单据编号,单据类型,src,COUNT(*) n,MIN(asp_user1) u,MIN(asp_time1) t
      FROM outh WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 单据编号,单据类型,src FOR JSON PATH;
      SELECT 领料单号,退料单号,状态 FROM wo_pick_doc WHERE ISNULL(asp_cancel,'N')<>'Y' FOR JSON PATH;
      SELECT 操作类型,asp_user1,COUNT(*) n,MIN(asp_time1) t,MAX(asp_time1) t2 FROM bd_finish_bin
      WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 操作类型,asp_user1 FOR JSON PATH""")
