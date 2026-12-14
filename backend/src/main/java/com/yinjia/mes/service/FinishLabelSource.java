package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 仅从有效产成品入库明细取数。重存草稿可能重插明细，历史占用不能只认物理 id。 */
@Service
public class FinishLabelSource {
    static final ZoneId FACTORY=ZoneId.of("Asia/Shanghai");
    private final JdbcTemplate db;

    public FinishLabelSource(JdbcTemplate db) { this.db=db; }

    // 同单、同产品、同批号合计，即使分仓或序号为空也只算一次可打量。
    private static final String GROUPS = """
        WITH batches AS (
            SELECT MIN(d.id) 行id,h.单据编号 入库单号,ISNULL(h.加工单号,N'') 工单号,
                   ISNULL(h.工单行号,0) 工单行号,d.产品编码,MAX(d.产品名称) 产品名称,
                   MAX(d.规格型号) 规格型号,ISNULL(d.批号,N'') 批号,MAX(d.计量单位) 计量单位,
                   SUM(d.实收数量) 实收数量,CONVERT(char(10),h.单据日期,23) 单据日期
              FROM dbo.bd_finish_in h JOIN dbo.bl_finish_in d ON h.单据编号=d.单据编号
             WHERE ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y'
               AND ISNULL(h.单据状态,N'') NOT IN (N'作废',N'已作废',N'已中止',N'删除申请中')
               AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status st WHERE st.panel_code='FINISH_IN'
                   AND st.doc_no=h.单据编号 AND (st.canceled='Y' OR st.stopped='Y' OR st.deleting='Y'))
               AND ISNULL(d.产品编码,N'')<>N'' %s
             GROUP BY h.单据编号,h.加工单号,h.工单行号,h.单据日期,d.产品编码,ISNULL(d.批号,N'')
            HAVING SUM(d.实收数量)>0 AND COUNT(DISTINCT d.计量单位)=1
               AND UPPER(TRIM(MAX(d.计量单位))) IN (N'支',N'个',N'件',N'套',N'只',N'台',N'根',N'条',N'盒',N'片',N'PCS',N'PC',N'份')
        )
        SELECT %s g.*,ISNULL(a.qty,0) 已打数量,g.实收数量-ISNULL(a.qty,0) 可打数量
          FROM batches g
          OUTER APPLY (SELECT SUM(CONVERT(bigint,l.本次数量)) qty FROM dbo.wo_finish_label_head l
             WHERE l.入库单号=g.入库单号 AND l.产品编码=g.产品编码 AND l.批号=g.批号 AND l.asp_cancel='N') a
         WHERE 1=1 %s ORDER BY g.单据日期 DESC,g.行id DESC
        """;

    public List<Map<String,Object>> search(String term,int line,String receipt) {
        String q=term.trim();
        if (q.length()>1200 || receipt.length()>80 || line<0) throw new IllegalArgumentException("请核对查询内容");
        if (!receipt.isBlank()) {
            // 电脑端从当前单据进入，禁止模糊匹配其它单号。
            return db.queryForList(GROUPS.formatted("AND h.单据编号=?","",""),receipt.trim());
        }
        if (q.startsWith("FG1:") || q.contains("@FG2:")) {
            return db.queryForList(GROUPS.formatted("","","""
                 AND EXISTS(SELECT 1 FROM dbo.wo_finish_label_head l
                    JOIN dbo.wo_finish_label_detail x ON x.单据编号=l.单据编号
                    WHERE l.入库单号=g.入库单号 AND l.产品编码=g.产品编码 AND l.批号=g.批号
                      AND COALESCE(x.码文,x.箱码)=? AND l.asp_cancel='N' AND x.asp_cancel='N')
                 """),q);
        }
        if (line>0) return db.queryForList(GROUPS.formatted("AND h.加工单号=? AND h.工单行号=?","",""),q,line);
        if (q.isEmpty()) return db.queryForList(GROUPS.formatted("","TOP 60",""));
        return db.queryForList(GROUPS.formatted("""
                AND (h.单据编号=? OR h.加工单号=? OR d.产品编码=? OR d.批号=?)
                ""","",""),q,q,q,q);
    }

    Map<String,Object> source(long id,boolean lock) {
        String no=db.queryForList("SELECT 单据编号 FROM dbo.bl_finish_in WHERE id=? AND ISNULL(asp_cancel,'N')<>'Y'",
                String.class,id).stream().findFirst().orElseThrow(FinishLabelSource::changed);
        if (lock) {
            // 按入库单串行化手机和电脑取号。保留明细读锁至事务结束，禁止同时调整数量。
            db.queryForList("SELECT id FROM dbo.bd_finish_in WITH(UPDLOCK,HOLDLOCK) WHERE 单据编号=?",no);
            db.queryForList("SELECT id FROM dbo.bl_finish_in WITH(HOLDLOCK) WHERE 单据编号=?",no);
        }
        return db.queryForList(GROUPS.formatted("AND h.单据编号=?","","AND g.行id=?"),no,id)
                .stream().findFirst().orElseThrow(FinishLabelSource::changed);
    }

    static IllegalStateException changed() {
        return new IllegalStateException("入库明细或已打数量有变化，请刷新重选");
    }

    public Map<String,Object> details(long id) {
        var g=source(id,false);
        var out=new LinkedHashMap<String,Object>();
        out.put("明细",g);
        out.put("今天",LocalDate.now(FACTORY).toString());
        out.put("组装日期",assemblyDay(g.get("批号").toString()));
        out.put("炭棒日期候选",db.queryForList("""
                SELECT DISTINCT CONVERT(char(10),灌料日期,23) FROM dbo.wo_carb_batch
                WHERE 工单号=? AND 工单行号=? AND 产品编码=? AND asp_cancel='N' ORDER BY 1 DESC
                """,String.class,g.get("工单号"),g.get("工单行号"),g.get("产品编码")));
        out.put("记录",boxes(g,"",""));
        return out;
    }

    // 报工派生批号为完工日 yyyyMMdd。非日期批号不以入库日或当前日猜测。
    private static String assemblyDay(String lot) {
        try {
            LocalDate d=LocalDate.parse(lot.trim(),DateTimeFormatter.BASIC_ISO_DATE);
            if (d.getYear()>=2000 && !d.isAfter(LocalDate.now(FACTORY))) return d.toString();
        } catch (DateTimeParseException ignored) { /* 手工批号待确认 */ }
        return "";
    }

    List<Map<String,Object>> boxes(Map<String,Object> g,String no,String code) {
        return db.queryForList("""
            SELECT h.单据编号,h.产品编码,h.产品名称,h.炭棒尺寸,h.每箱数量,h.本次数量,h.纸张,h.带二维码,
                   CONVERT(char(10),h.炭棒日期,23) 炭棒日期,CONVERT(char(10),h.组装日期,23) 组装日期,
                   CONVERT(char(16),h.asp_time1,120) 打码时间,COALESCE(d.码文,d.箱码) 箱码,d.箱序号,d.装箱数量,d.打印次数
              FROM dbo.wo_finish_label_head h JOIN dbo.wo_finish_label_detail d ON d.单据编号=h.单据编号
             WHERE h.入库单号=? AND h.产品编码=? AND h.批号=? AND h.asp_cancel='N' AND d.asp_cancel='N'
               AND (?=N'' OR h.单据编号=?) AND (?=N'' OR COALESCE(d.码文,d.箱码)=?)
             ORDER BY h.id DESC,d.箱序号
            """,g.get("入库单号"),g.get("产品编码"),g.get("批号"),no,no,code,code);
    }
}
