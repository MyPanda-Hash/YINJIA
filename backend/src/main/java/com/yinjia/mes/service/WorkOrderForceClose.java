package com.yinjia.mes.service;

import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** 调用方持有事务。先锁工单行，再改变唯一有效的确认记录和排产状态。 */
public final class WorkOrderForceClose {
    private WorkOrderForceClose() {}

    public static Map<String,Object> change(JdbcTemplate db, long id, String no, String reason,
                                             boolean cancel, String user, Long confirmationId) {
        if (reason == null || reason.isBlank() || reason.length()>200)
            throw new IllegalArgumentException("原因须填写 1 至 200 字");
        var rows = db.queryForList("SELECT p.pl_no,p.pl_xc,ISNULL(p.pl_sl,0) AS [plan],ISNULL(p.rk_sl,0) AS qty,"
                + PlangClose.replenishedQty("p") + " AS rep," + PlangClose.closedFlag("p") + " AS 结案"
                + " FROM dbo.plang p WITH (UPDLOCK,ROWLOCK) WHERE p.id=? AND p.pl_no=?"
                + " AND ISNULL(p.asp_cancel,'N')<>'Y'",id,no);
        if (rows.size()!=1) throw new IllegalStateException("工单行不存在或已作废");
        var row = rows.getFirst();
        if (cancel) {
            // 锁只覆盖本次事务。弹窗打开后若有人撤销又重新确认，旧请求不得撤销新记录。
            if (confirmationId == null || confirmationId <= 0 ||
                    db.update("UPDATE dbo.wo_force_close SET 取消原因=?,asp_user2=?,asp_time2=SYSDATETIME()"
                    + " WHERE 工单行id=? AND id=? AND asp_time2 IS NULL",reason,user,id,confirmationId)!=1)
                throw new IllegalStateException("强制结案记录已变化，请刷新后核对");
        } else {
            if ("Y".equals(row.get("结案"))) throw new IllegalStateException("工单已结案");
            ProductionClosure.requireForceReady(db,id);
            db.update("INSERT INTO dbo.wo_force_close(工单行id,工单号,工单行号,排产数量,入库数量,补产数量,结案原因,asp_user1)"
                    + " VALUES(?,?,?,?,?,?,?,?)",id,no,row.get("pl_xc"),row.get("plan"),row.get("qty"),row.get("rep"),reason,user);
        }
        String expected = cancel ? "N" : "Y";
        db.update("UPDATE dbo.plang SET ja=?,asp_user2=?,asp_time2=GETDATE() WHERE id=?",expected,user,id);
        String actual = db.queryForObject("SELECT "+PlangClose.closedFlag("p")+" FROM dbo.plang p WHERE p.id=?",String.class,id);
        if (!expected.equals(actual)) throw new IllegalStateException("工单结案状态未生效");
        WorkOrderScheduleRecord.sync(db,id,user);
        return Map.of("工单号",no,"工单行号",row.get("pl_xc"),"结案",expected);
    }
}
