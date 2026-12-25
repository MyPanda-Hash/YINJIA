package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 同一事务内先锁定账号与请求，再保存单据，过账成功后才登记回执。 */
record WorkReportReceipt(String actor, String id, String hash) {
    static WorkReportReceipt of(String actor, String id, Map<String,Object> line) {
        if (id == null || id.isBlank())
            throw new IllegalArgumentException("缺少报工请求号，请刷新页面后重试");
        if (!UUID.fromString(id).toString().equalsIgnoreCase(id))
            throw new IllegalArgumentException("报工请求号格式无效");
        try {
            var sha = MessageDigest.getInstance("SHA-256");
            for (String key : List.of("工单号","工单行号","工序","报工数量","批次号","生产线")) {
                String value = String.valueOf(line.getOrDefault(key, "")).trim();
                sha.update((value.length()+":"+value).getBytes(StandardCharsets.UTF_8));
            }
            // 框标码含产品和碳棒批次。普通工单不追加任何字节，历史回执仍可原样重试。
            if (line.containsKey("框标码")) {
                String qr = String.valueOf(line.get("框标码")).trim();
                sha.update((qr.length()+":"+qr).getBytes(StandardCharsets.UTF_8));
            }
            return new WorkReportReceipt(actor, id, HexFormat.of().formatHex(sha.digest()));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    String previous(JdbcTemplate jdbc) {
        var rows = jdbc.queryForList("SELECT doc_no,payload_hash,asp_cancel FROM dbo.wo_report_request WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE username=? AND request_id=?", actor,id);
        if (rows.isEmpty()) return null;
        var row = rows.getFirst();
        if (!hash.equals(row.get("payload_hash")) || "Y".equals(row.get("asp_cancel")))
            throw new IllegalStateException("报工请求与原回执不一致，请核对原单 " + row.get("doc_no"));
        String no = (String)row.get("doc_no");
        jdbc.queryForList("SELECT doc_no FROM yj_doc_status WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE panel_code='WO_REPORT' AND doc_no=?", String.class, no);
        return no;
    }

    void recordSuccess(JdbcTemplate jdbc,String no) {
        int n = jdbc.update("INSERT dbo.wo_report_request(username,request_id,doc_no,payload_hash,"
                + "asp_user1,asp_time1,asp_user2,asp_time2) VALUES(?,?,?,?,LEFT(?,50),SYSDATETIME(),LEFT(?,50),SYSDATETIME())",
                actor,id,no,hash,actor,actor);
        if (n != 1) throw new IllegalStateException("报工回执保存失败");
    }
}
