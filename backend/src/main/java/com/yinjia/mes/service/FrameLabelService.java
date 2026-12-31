package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 灌料扫码只预览。确认时重新核对称重件，在同一事务内取碳棒批次、逐框登记。 */
@Service
public class FrameLabelService {
    private final JdbcTemplate jdbc;
    private static final ZoneId FACTORY = ZoneId.of("Asia/Shanghai");

    public FrameLabelService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Scan(String 工单号, int 工单行号, String 二维码内容, long 半成品件id,
                       String 张数, String 请求号, String 已确认上次混料单号, String 已确认本次混料单号) {}

    public static final class MixChanged extends RuntimeException {
        private final Map<String,Object> details;

        MixChanged(String previous, String current) {
            super("混料编号已更换，请核对后再打印");
            details = Map.of("上次混料单号", previous, "本次混料单号", current);
        }

        public Map<String,Object> details() { return details; }
    }

    public List<Map<String,Object>> orders(String wo, int line) {
        var rows = jdbc.queryForList("""
                SELECT pl_no 工单号, pl_xc 工单行号, dm 产品编码, mc 产品名称, scx 生产线
                FROM dbo.plang WHERE pl_no=? AND (?=0 OR pl_xc=?) AND ISNULL(asp_cancel,'N')<>'Y'
                ORDER BY pl_xc
                """,wo.trim(),line,line);
        if (rows.isEmpty()) throw new IllegalArgumentException("未找到有效工单行");
        return rows;
    }

    public Map<String,Object> scan(Scan input) {
        var candidates = matches(input,false);
        return Map.of("候选", candidates, "生产日期",LocalDateTime.now(FACTORY).toLocalDate().toString(),
                "上次混料单号", lastPrintedMix(input.工单号().trim()));
    }

    // 按整张工单取最近一笔已打印登记。补打只增加次数，不改变原登记顺序。
    private String lastPrintedMix(String wo) {
        var rows = jdbc.queryForList("""
                SELECT TOP 1 f.混料单号
                FROM dbo.wo_frame_label f JOIN dbo.wo_carb_batch b ON b.批次号=f.批次号
                WHERE b.工单号=? AND b.asp_cancel='N' AND f.asp_cancel='N'
                  AND f.框序号=1 AND f.打印次数>0
                ORDER BY f.id DESC
                """, wo);
        return rows.isEmpty() ? "" : MixData.trim(rows.getFirst().get("混料单号"));
    }

    private List<Map<String,Object>> matches(Scan input, boolean printing) {
        String qr = input.二维码内容() == null ? "" : input.二维码内容().trim();
        boolean bag = SemiBagCode.valid(qr);
        if (input.工单号() == null || input.工单号().isBlank() || input.工单行号() <= 0
                || qr.length() > 120 || (!bag && !qr.matches("[^|]+\\|[^|]+\\|[0-9]+(?:\\.[0-9]+)?")))
            throw new IllegalArgumentException("请扫混料称重标识卡");
        // 领料后仍可灌料。新标按完整袋码区分同重袋，确认时另核对扫码返回的半成品件 id。
        // 旧标的第二段是称重日，沿原件反查真实配料批次。同批同重量可能对应多锅，交给现场选印在卡上的 PL 号。
        var rows = jdbc.queryForList("""
                SELECT s.id 半成品件id,s.混料单号,s.工单号,s.工单行号,s.产品编码,s.产品名称,s.规格型号,
                       s.重量,s.领料单号,m.配料批次号%s
                FROM dbo.wo_semi_print s %s
                JOIN dbo.plang p ON p.pl_no=s.工单号 AND p.pl_xc=s.工单行号 AND p.dm=s.产品编码
                CROSS APPLY (
                    SELECT MIN(NULLIF(TRIM(l.配料批次号),N'')) 配料批次号
                    FROM dbo.wo_mixing_list l
                    WHERE l.单据编号=s.混料单号 AND l.工单号=s.工单号 AND l.工单行号=s.工单行号
                      AND l.标记='Y' AND ISNULL(l.asp_cancel,'N')<>'Y'
                    HAVING COUNT(DISTINCT NULLIF(TRIM(l.配料批次号),N''))=1
                ) m
                WHERE s.工单号=? AND s.工单行号=? AND s.二维码内容%s=? AND s.重量>0
                  AND ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(s.asp_cancel,'N')<>'Y'
                  AND (?=0 OR s.id=?) ORDER BY s.id DESC
                """.formatted(bag ? ",s.序号 AS 袋号" : "", printing ? "WITH (UPDLOCK,HOLDLOCK)" : "",
                        bag ? " COLLATE Latin1_General_100_BIN2" : ""),
                input.工单号().trim(),input.工单行号(),qr,input.半成品件id(),input.半成品件id());
        if (rows.isEmpty()) throw new IllegalArgumentException("标识卡与工单行不符或没有有效的混料批次");
        return rows;
    }

    @Transactional
    public Map<String,Object> print(Scan input, String user) {
        if (input.张数()==null || !input.张数().matches("[1-9][0-9]?|100"))
            throw new IllegalArgumentException("打印张数须为 1 到 100 的整数");
        int count = Integer.parseInt(input.张数());
        if (input.半成品件id()<=0 || input.请求号()==null || !input.请求号().matches("[a-zA-Z0-9-]{12,80}"))
            throw new IllegalArgumentException("请重新扫描混料标识卡");
        // 只限制新灌料登记。查看和补打原框标仍沿用原批次与原单号。
        ProductionOrderGuard.requireActive(jdbc, MixData.trim(input.工单号()), input.工单行号());
        // 数据库事务锁覆盖跨实例并发，提交或回滚自动释放。所有工单共用当日流水。
        // 直接在去重查询中取写锁，SQL Server 隐式事务也能在首次读表时建立事务。
        if (!jdbc.queryForList("SELECT TOP 1 id FROM dbo.wo_frame_label WITH (TABLOCKX,HOLDLOCK)"
                + " WHERE 请求号=?",input.请求号()).isEmpty())
            throw new IllegalStateException("已登记，请在最近打印中核对");
        var piece = matches(input,true).getFirst();
        // 扫码到提交之间，其他工位可能已打印。确认只对锁内复核的这对单号生效。
        String previous = lastPrintedMix(input.工单号().trim());
        String current = MixData.trim(piece.get("混料单号"));
        if (!previous.isEmpty() && !previous.equals(current)
                && !(previous.equals(input.已确认上次混料单号()) && current.equals(input.已确认本次混料单号())))
            throw new MixChanged(previous,current);
        LocalDateTime now = LocalDateTime.now(FACTORY);
        String batch = allocate(piece,now,user);
        String day = now.format(DateTimeFormatter.ofPattern("yyMMdd"));
        int seq = jdbc.queryForObject("SELECT ISNULL(MAX(CAST(SUBSTRING(单据编号,9,12) AS int)),0)+1"
                + " FROM dbo.wo_frame_label WHERE 单据编号 LIKE ?",Integer.class,"FL"+day+"%");
        String no = "FL"+day+String.format(Locale.ROOT,"%04d",seq);
        String qr = piece.get("产品编码").toString().trim()+"|"+batch;
        jdbc.batchUpdate("""
                INSERT dbo.wo_frame_label (单据编号,框序号,请求号,批次号,混料单号,半成品件id,
                    物料名称,规格型号,生产日期,二维码内容,asp_user1,asp_time1)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """,java.util.stream.IntStream.rangeClosed(1,count).mapToObj(i -> new Object[]{
                no,i,input.请求号(),batch,piece.get("混料单号"),input.半成品件id(),piece.get("产品名称"),
                piece.get("规格型号"),now.toLocalDate(),qr,user,now}).toList());
        return document(no);
    }

    private String allocate(Map<String,Object> piece, LocalDateTime now, String user) {
        var wo = piece.get("工单号");
        var line = piece.get("工单行号");
        var mix = piece.get("配料批次号");
        var day = now.toLocalDate();
        var last = jdbc.queryForList("""
                SELECT TOP 1 批次号,配料批次号,CONVERT(char(10),灌料日期,23) 日期
                FROM dbo.wo_carb_batch WHERE 工单号=? AND 工单行号=? AND asp_cancel='N' ORDER BY id DESC
                """,wo,line);
        if (!last.isEmpty() && day.toString().equals(last.getFirst().get("日期"))
                && mix.equals(last.getFirst().get("配料批次号")))
            return last.getFirst().get("批次号").toString();
        int seq = jdbc.queryForObject("SELECT ISNULL(MAX(流水序号),0)+1 FROM dbo.wo_carb_batch WHERE 灌料日期=?",
                Integer.class,day);
        String batch = day.format(DateTimeFormatter.BASIC_ISO_DATE)+String.format(Locale.ROOT,"-%02d",seq);
        jdbc.update("""
                INSERT dbo.wo_carb_batch(批次号,灌料日期,流水序号,工单号,工单行号,配料批次号,产品编码,asp_user1,asp_time1)
                VALUES (?,?,?,?,?,?,?,?,?)
                """,batch,day,seq,wo,line,mix,piece.get("产品编码"),user,now);
        return batch;
    }

    public Map<String,Object> document(String no) {
        var rows = documents(no);
        if (no==null || no.isBlank() || rows.isEmpty()) throw new IllegalArgumentException("未找到打印记录");
        return rows.getFirst();
    }

    public List<Map<String,Object>> documents(String no) {
        return jdbc.queryForList("""
                SELECT TOP 20 f.单据编号,f.批次号,b.配料批次号,b.工单号,b.工单行号,b.产品编码,
                    f.物料名称 产品名称,f.规格型号,f.混料单号,f.二维码内容,CONVERT(char(10),f.生产日期,23) 生产日期,
                    CONVERT(char(19),f.asp_time1,120) 打印时间,f.打印次数,
                    (SELECT COUNT(*) FROM dbo.wo_frame_label x WHERE x.单据编号=f.单据编号) 张数
                FROM dbo.wo_frame_label f JOIN dbo.wo_carb_batch b ON b.批次号=f.批次号
                WHERE f.框序号=1 AND f.asp_cancel='N'
                """ + (no==null ? "" : " AND f.单据编号=?") + " ORDER BY f.id DESC",
                no==null ? new Object[0] : new Object[]{no});
    }

    public int printed(String no, String user) {
        return jdbc.update("UPDATE dbo.wo_frame_label SET 打印次数=打印次数+1,asp_user2=?,asp_time2=?"
                +" WHERE 单据编号=? AND asp_cancel='N'",user,LocalDateTime.now(FACTORY),no);
    }
}
