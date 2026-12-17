"""冻结的 12/17 工作簿源数据 + 单头原始 ID。仅按行号、面板、单号共同定位。"""
from collections import Counter
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[3]
OLD = ROOT / "_scratch/stock-doc-review-20261217"
OUT = ROOT / "_scratch/stock-doc-clean-20261218"
DOCS = {"purchase_in":1,"finish_in":2,"other_in":3,"sale_out":5,"material_out":6,"other_out":7}
VALID = {"采购入库单":"purchase_in","产成品入库单":"finish_in","其他入库单":"other_in",
         "销售出库单":"sale_out","生产领料单":"material_out","其他出库单":"other_out"}
DROPS = {"领料补录":56,"配对入库":56,"模拟领料":34,"销售测试":11,"负库存配平":39,"金蝶旧批":1490}
ORIGINAL = "3a497d823aa4ab83258a5a46cb23b42d565a032a0262411c2e7ae434c821a4b7"


def manifest():
    raw=(OLD/"review.json").read_bytes()
    if hashlib.sha256(raw).hexdigest()!=ORIGINAL:
        raise ValueError("清单不符")
    rows=json.loads(raw)[2]
    assert Counter(x[2] for x in rows)==dict(DROPS,金蝶同步=5450,业务关联=382,待核草稿=5)
    docs={}
    for h in DOCS:
        for x in json.loads((OLD/(h+".json")).read_text(encoding="utf8"))[1]:
            docs[h,x["单据编号"]]=x
    out=[]
    for row in rows:
        no,label,kind,day=row[:4]
        h=VALID[label]
        r=docs[h,no]
        assert r["单据日期"]==day and (r.get("asp_user1") or "")==row[7]
        assert r["asp_time1"]==row[8] and r.get("asp_cancel")!="Y" and r.get("canceled")!="Y"
        assert re.fullmatch(r"[A-Za-z0-9\-]+",no)
        out.append((h.upper(),no,int(r["id"]),DOCS[h],kind,int(kind in DROPS),day,row[7],row[8],
                    str(r.get("外部数据ID","")),row[13] or "",row[15],row[16],row[22],row[10] or ""))
    assert len(set(x[1] for x in out))==7523
    return out


def literal(x):
    return str(x) if isinstance(x,int) else "N'"+x.replace("'","''")+"'"


def init():
    rows=manifest()
    sql="""CREATE TABLE #scope(pc varchar(20) COLLATE DATABASE_DEFAULT, no nvarchar(80) COLLATE DATABASE_DEFAULT PRIMARY KEY,
     hid int, src int, kind nvarchar(15), rm bit, dt date, who nvarchar(80), stamp datetime2(7),
     ext nvarchar(120), erp nvarchar(120), lines int, flows int, events int, shr nvarchar(120));"""
    for i in range(0,len(rows),700):
        sql+="\nINSERT #scope VALUES "+",\n".join("("+",".join(map(literal,row))+")" for row in rows[i:i+700])+";\n"
    return sql+"""
    SELECT * INTO #d FROM #scope WHERE rm=1;
    CREATE UNIQUE CLUSTERED INDEX IX_d ON #d(no);
    IF (SELECT COUNT(*) FROM #d)<>1686 THROW 51002,'manifest mismatch',1;
    """


def heads():
    arms=[]
    for h,num in DOCS.items():
        ext="外部数据ID" if num not in (1,6) else "N''"
        arms.append(f"""SELECT '{h.upper()}' pc,id hid,单据编号 no,单据日期 dt,asp_user1 who,asp_time1 stamp,asp_cancel soft,
          {ext} ext, ERP单号 erp,是否已转ERP sent FROM dbo.bd_{h}""")
    return "SELECT z.*,d.canceled,d.shr INTO #heads FROM ("+" UNION ALL ".join(arms)+""") z
          LEFT JOIN dbo.yj_doc_status d ON d.panel_code=z.pc AND d.doc_no=z.no;
          CREATE INDEX IX_heads ON #heads(no);"""


def related():
    cuts={}
    for h,num in DOCS.items():
        cuts["bl_"+h]=f"t.单据编号=d.no AND d.src={num}"
    for tbl in ["inh","outh"]:
        cuts[tbl]="t.单据编号=d.no AND t.src=d.src"
    for tbl in ["yj_doc_status","yj_doc_annotation","yj_doc_modify_log","yj_attachment","yj_form_approval","yj_message"]:
        cuts[tbl]="t.panel_code=d.pc AND t.doc_no=d.no"
    cuts["yj_message"]="t.面板编码=d.pc AND t.单据编号=d.no"
    cuts["yj_form_approval"]="t.panel_code=d.pc AND t.form_no=d.no"
    for tbl in ["form_flow_link","yj_doc_batch"]:
        for side in ["source","target"]:
            cuts[tbl+":"+side]=f"t.{side}_panel_code=d.pc AND t.{side}_form_no=d.no"
    return cuts


def refs():
    data=json.loads((OUT/"inspect.json").read_text(encoding="utf8"))
    tests=[]
    for c in data[2]:
        tbl,col=c["tbl"],c["col"]
        if not re.match(r"^(plang|plang_pc|scjl|wo_|bd_|bl_|qc_|sl_recv)",tbl):
            continue
        if not re.search("领料单号|入库单号|出库单号|退料单号|来源单号|^ll_no|^rk_no|^lldh|^cgrkdh|^post_no",col):
            continue
        if c["typ"] not in ("varchar","nvarchar","char","nchar"):
            continue
        assert re.fullmatch(r"\w+",tbl+col)
        tests.append(f"""SELECT N'{tbl}.{col}' tag,COUNT(*) n FROM dbo.[{tbl}] t JOIN #d d ON
         t.[{col}]=d.no""")
    return tests


def probe():
    tests=[f"SELECT '{k}' tag,COUNT(*) n FROM dbo.{k.split(':')[0]} t JOIN #d d ON {cond}"
           for k,cond in related().items()] + refs()
    return init()+heads()+"""
    SELECT s.kind,s.pc,COUNT(*) planned,COUNT(t.hid) hits,
     SUM(CASE WHEN ISNULL(t.who,'')<>s.who OR t.stamp<>s.stamp OR t.dt<>s.dt OR ISNULL(t.ext,'')<>s.ext
       OR ISNULL(t.erp,'')<>s.erp OR ISNULL(t.shr,'')<>s.shr OR t.soft='Y' OR t.canceled='Y' THEN 1 ELSE 0 END) changes
     FROM #scope s LEFT JOIN #heads t ON t.pc=s.pc AND t.no=s.no AND t.hid=s.hid GROUP BY s.kind,s.pc FOR JSON PATH;
    SELECT * FROM ("""+" UNION ALL ".join(tests)+""") chk WHERE n>0 FOR JSON PATH;
    SELECT pc,COUNT(*) n,SUM(CASE WHEN soft='Y' OR canceled='Y' THEN 0 ELSE 1 END) active FROM #heads GROUP BY pc FOR JSON PATH;
    SELECT TOP 10 导入时间 ts,导入类型 typ,总行数 n,成功数 ok,失败数 fail,跳过数 skipped FROM erp_imp_log
      WHERE 导入类型 LIKE N'%销售出库%' ORDER BY id DESC FOR JSON PATH;
    SELECT 'plang' tbl,p.asp_cancel,p.ja,COUNT(*) n,SUM(CASE WHEN p.rk_sl>0 THEN 1 ELSE 0 END) rk,
     SUM(CASE WHEN p.rk_no<>'' THEN 1 ELSE 0 END) rkn FROM plang p WHERE EXISTS
     (SELECT 1 FROM #d d JOIN bd_finish_in a ON a.单据编号=d.no AND d.src=2 WHERE a.加工单号=p.pl_no)
     GROUP BY p.asp_cancel,p.ja FOR JSON PATH;
    SELECT t.name,OBJECT_DEFINITION(t.object_id) defn FROM sys.triggers t WHERE t.parent_id IN
    (OBJECT_ID('dbo.plang'),OBJECT_ID('dbo.yj_doc_status')) FOR JSON PATH;
    SELECT 'plang' tbl, p.ll_no2 ll,p.rk_no rk,p.asp_cancel soft FROM plang p WHERE EXISTS
     (SELECT 1 FROM #d d WHERE CHARINDEX(d.no,p.rk_no)>0 OR CHARINDEX(d.no,p.ll_no2)>0)
    UNION ALL SELECT 'plang_pc',p.ll_no2,p.rk_no,p.asp_cancel FROM plang_pc p WHERE EXISTS
     (SELECT 1 FROM #d d WHERE CHARINDEX(d.no,p.rk_no)>0 OR CHARINDEX(d.no,p.ll_no2)>0)
    UNION ALL SELECT 'scjl',NULL,p.post_no,p.asp_cancel FROM scjl p WHERE EXISTS
     (SELECT 1 FROM #d d WHERE CHARINDEX(d.no,p.post_no)>0) FOR JSON PATH;
    SELECT src,COUNT(*) n FROM v_stock_movement GROUP BY src FOR JSON PATH;
    SELECT 期间,状态,行数 FROM bd_stock_close FOR JSON PATH;
    """
