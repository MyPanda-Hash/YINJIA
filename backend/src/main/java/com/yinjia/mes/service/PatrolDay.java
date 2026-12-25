package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.MoldInspectionOrders.PATROL;
import static com.yinjia.mes.service.MoldStandards.text;

/** 手机追加、桌面保存和送审共用巡线表头锁。调用方事务结束前禁止其他人并发改写当天明细。 */
final class PatrolDay {
    private PatrolDay() {}

    /** 包含空范围锁，防止两部手机都认为应当建第一张。当日多张历史单不擅自合并。 */
    static List<String> lockDay(JdbcTemplate db, LocalDate day) {
        return db.queryForList("""
                SELECT h.单据编号
                FROM dbo.qc_line_patrol_head h WITH (UPDLOCK,HOLDLOCK)
                LEFT JOIN dbo.yj_doc_status s WITH (UPDLOCK,HOLDLOCK)
                  ON s.panel_code='QC_LINE_PATROL' AND s.doc_no=h.单据编号
                WHERE h.单据日期=? AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(s.canceled,'N')<>'Y'
                """, String.class, day);
    }

    static String unique(List<String> rows) {
        if (rows.size()>1) throw new IllegalStateException("当天已有多张巡线单，请先在电脑端核对");
        return rows.isEmpty() ? "" : text(rows.getFirst());
    }

    static Map<String,Object> lockDraft(JdbcTemplate db, String no) {
        var rows = db.queryForList("""
                SELECT CONVERT(char(10),h.单据日期,23) AS 单据日期,h.mobile_request_id,
                       s.canceled,s.pending,s.archived,s.shr,s.stopped,s.modify_state,s.deleting
                FROM dbo.qc_line_patrol_head h WITH (UPDLOCK,HOLDLOCK)
                LEFT JOIN dbo.yj_doc_status s WITH (UPDLOCK,HOLDLOCK)
                  ON s.panel_code='QC_LINE_PATROL' AND s.doc_no=h.单据编号
                WHERE h.单据编号=? AND ISNULL(h.asp_cancel,'N')<>'Y'
                """, no);
        if (rows.size()!=1 || !"草稿".equals(QueryService.docStatus(PATROL,rows.getFirst())))
            throw new IllegalStateException("巡线单已送审、关闭或不存在，请刷新后核对");
        return rows.getFirst();
    }

    // 与日期锁使用同一个值，跨零点取号也不能写到次日。带明细的创建（含复制）不能静默丢弃内容。
    static String prepareCreate(JdbcTemplate db, Map<String,Object> head, List<Map<String,Object>> items) {
        boolean open = items.isEmpty() && head.keySet().stream().allMatch("单据日期"::equals);
        LocalDate day = head.containsKey("单据日期") ? date(head) : LocalDate.now();
        String existing = unique(lockDay(db,day));
        if (!existing.isEmpty() && !open) throw new IllegalStateException("该日期已有巡线单，请打开原单核对");
        if (items.stream().anyMatch(item -> !text(item.get("id")).isEmpty()))
            throw new IllegalArgumentException("巡线明细不属于当前单据，请刷新");
        head.put("单据日期", day.toString());
        return existing;
    }

    private static LocalDate date(Map<String,Object> head) {
        String value = text(head.get("单据日期"));
        try {
            return LocalDate.parse(value.length()>10 && (value.charAt(10)=='T' || value.charAt(10)==' ')
                    ? value.substring(0,10) : value);
        } catch (java.time.format.DateTimeParseException e) {
            throw new IllegalArgumentException("请填写有效的巡线日期");
        }
    }

    // 日期、单号及有序有效明细的完整快照。用数据库原值，不依赖客户端格式或时间戳精度。
    static String version(JdbcTemplate db, String no) {
        return db.queryForObject("""
                SELECT CONVERT(varchar(64),HASHBYTES('SHA2_256',(
                    SELECT h.单据编号,h.单据日期,
                           (SELECT d.* FROM dbo.qc_line_patrol_detail d
                            WHERE d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,'N')<>'Y'
                            ORDER BY d.id FOR JSON PATH, INCLUDE_NULL_VALUES) AS 明细
                    FROM dbo.qc_line_patrol_head h WHERE h.单据编号=?
                    FOR JSON PATH, INCLUDE_NULL_VALUES)),2)
                """,String.class,no);
    }

    static void checkVersion(JdbcTemplate db, String no, Map<String,Object> form) {
        lockDraft(db,no);
        String expected=text(form.get("巡线版本"));
        if (expected.isEmpty() || !expected.equals(version(db,no)))
            throw new IllegalStateException("巡线单已更新，请刷新并核对全部记录后重新提交");
    }

    static boolean hasDetails(JdbcTemplate db, String no) {
        lockDraft(db,no);
        return db.queryForObject("""
                SELECT COUNT(*) FROM dbo.qc_line_patrol_detail
                WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, Integer.class,no)>0;
    }

    static void guardSave(JdbcTemplate db, String no, Map<String,Object> head, List<Map<String,Object>> items) {
        if (no==null || no.isBlank()) return;
        var current=lockDraft(db,no);
        head.remove("单据编号");
        var sent = new HashSet<String>();
        for (var item:items) {
            String id=text(item.get("id"));
            if (!id.isBlank() && !sent.add(id)) throw new IllegalArgumentException("巡线明细重复，请刷新");
        }
        var existing = db.queryForList("""
                SELECT id,mobile_request_id FROM dbo.qc_line_patrol_detail WITH (UPDLOCK,HOLDLOCK)
                WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'
                """,no);
        boolean mobile=current.get("mobile_request_id")!=null;
        for (var row:existing) {
            boolean included=sent.remove(text(row.get("id")));
            if (row.get("mobile_request_id")==null) continue;
            mobile=true;
            if (!included) throw new IllegalStateException("手机巡线记录有更新或缺失，请刷新后核对全部记录");
        }
        if (!sent.isEmpty()) throw new IllegalArgumentException("巡线明细不属于当前单据，请刷新");
        if (!head.containsKey("单据日期")) return;
        LocalDate day=date(head);
        head.put("单据日期",day.toString());
        if (day.toString().equals(current.get("单据日期"))) return;
        if (mobile) throw new IllegalStateException("含手机记录的巡线单不能更换日期");
        if (!lockDay(db,day).isEmpty()) throw new IllegalStateException("该日期已有巡线单，请打开原单核对");
    }

    static int append(JdbcTemplate db, String no, Map<String,Object> row, String actor, String id, String hash) {
        lockDraft(db,no);
        int seq=db.queryForObject("""
                SELECT ISNULL(MAX(行号),0)+1 FROM dbo.qc_line_patrol_detail WITH (UPDLOCK,HOLDLOCK)
                WHERE 单据编号=?
                """,Integer.class,no);
        // 仅追加校验过的字段，不走整单 upsert，保留其他巡线人员、历史实测和第二产品。
        int count=db.update("""
                INSERT dbo.qc_line_patrol_detail
                  (单据编号,行号,车间,巡线时间,巡线人员,编号1,型号1,长度标准1,内径标准1,重量标准1,
                   长度实测1,内径实测1,重量实测1,两液密度,表面状态,跌落强度,抗压强度,结果判定,
                   asp_user1,asp_user2,asp_time1,asp_time2,asp_cancel,mobile_request_id,mobile_payload_hash)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,SYSDATETIME(),SYSDATETIME(),'N',CONVERT(uniqueidentifier,?),?)
                """,no,seq,row.get("车间"),row.get("巡线时间"),row.get("巡线人员"),row.get("编号1"),
                row.get("型号1"),row.get("长度标准1"),row.get("内径标准1"),row.get("重量标准1"),
                row.get("长度实测1"),row.get("内径实测1"),row.get("重量实测1"),row.get("两液密度"),
                row.get("表面状态"),row.get("跌落强度"),row.get("抗压强度"),row.get("结果判定"),actor,actor,id,hash);
        if (count!=1 || db.update("""
                UPDATE dbo.qc_line_patrol_head SET asp_user2=?,asp_time2=SYSDATETIME() WHERE 单据编号=?
                """,actor,no)!=1) throw new IllegalStateException("巡线追加失败");
        return seq;
    }
}
