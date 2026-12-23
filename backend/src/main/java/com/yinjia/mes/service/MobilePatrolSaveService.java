package com.yinjia.mes.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.yinjia.mes.service.MoldInspectionOrders.PATROL;
import static com.yinjia.mes.service.MoldStandards.text;

/** 手机每次只提交一条，按巡线日期合入同一张草稿，整单核对和送审由电脑完成。 */
@Service
public class MobilePatrolSaveService {
    public record Request(String requestId, Map<String, Object> formData, Map<String, Object> source) {}

    private final JdbcTemplate jdbc;
    private final PanelPermissionService permissions;
    private final PanelRegistry panels;
    private final ButtonService buttons;
    private final MoldInspectionOrders orders;
    private final ObjectMapper mapper;

    public MobilePatrolSaveService(JdbcTemplate jdbc, PanelPermissionService permissions, PanelRegistry panels,
                                   ButtonService buttons, MoldInspectionOrders orders, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.permissions = permissions;
        this.panels = panels;
        this.buttons = buttons;
        this.orders = orders;
        this.mapper = mapper;
    }

    @Transactional
    public Map<String, Object> save(Request request) {
        permissions.requirePanelView(PATROL);
        permissions.requireButton(PATROL, "新增");
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || text(auth.getName()).isEmpty()) throw new AccessDeniedException("请先登录");
        String actor = auth.getName();
        String id = text(request.requestId());
        if (id.length() != 36 || !UUID.fromString(id).toString().equalsIgnoreCase(id)) {
            throw new IllegalArgumentException("巡线请求号格式无效");
        }
        var body = request.formData();
        var source = request.source();
        if (body == null || source == null || !text(body.get("编号")).isEmpty()
                || !text(body.get("单据编号")).isEmpty()) throw new IllegalArgumentException("仅允许新建巡线记录");
        if (!(body.get("detail") instanceof Map<?, ?> detail)
                || !(detail.get("items") instanceof List<?> items) || items.size() != 1
                || !(items.getFirst() instanceof Map<?, ?> item)) {
            throw new IllegalArgumentException("手机新建巡线记录须选择一个工单行");
        }
        String hash = hash(body, source);

        LocalDate day;
        try {
            day = LocalDate.parse(text(body.get("单据日期")));
        } catch (DateTimeParseException invalid) {
            throw new IllegalArgumentException("请填写有效的巡线日期");
        }
        var locked = PatrolDay.lockDay(jdbc, day);
        var previous = previous(actor, id, hash);
        if (!previous.isEmpty()) return previous;
        String daily = PatrolDay.unique(locked);
        var row = validatedRow(day, item, source);
        if (!daily.isEmpty()) {
            int seq = PatrolDay.append(jdbc, daily, row, actor, id, hash);
            return Map.of("编号", daily, "行号", seq, "已存在", false);
        }
        var form = new LinkedHashMap<String, Object>();
        form.put("单据日期", day.toString());
        form.put("detail", Map.of("items", List.of(row)));
        var saved = buttons.save(panels.panel(PATROL), form, true);
        String no = text(saved.get("编号"));
        if (no.isEmpty() || jdbc.update("""
                UPDATE dbo.qc_line_patrol_head SET mobile_request_id=CONVERT(uniqueidentifier,?),mobile_payload_hash=?
                WHERE 单据编号=? AND asp_user1=? AND mobile_request_id IS NULL AND ISNULL(asp_cancel,'N')<>'Y'
                """, id, hash, no, actor) != 1) {
            throw new IllegalStateException("巡线回执登记失败，请重试");
        }
        if (jdbc.update("""
                UPDATE dbo.qc_line_patrol_detail SET mobile_request_id=CONVERT(uniqueidentifier,?),mobile_payload_hash=?
                WHERE 单据编号=? AND 行号=1 AND asp_user1=? AND ISNULL(asp_cancel,'N')<>'Y'
                """, id,hash,no,actor)!=1) throw new IllegalStateException("巡线首行回执登记失败");
        return Map.of("编号", no, "行号", 1, "已存在", false);
    }

    private Map<String,Object> previous(String actor, String id, String hash) {
        // 与筛选唯一索引同范围。已删或已作废记录也要读到，防止重试复活。
        var rows = jdbc.queryForList("""
                SELECT d.单据编号,d.mobile_payload_hash,h.asp_cancel,s.canceled,d.行号,d.asp_cancel AS removed
                FROM dbo.qc_line_patrol_detail d WITH (UPDLOCK,HOLDLOCK)
                JOIN dbo.qc_line_patrol_head h ON h.单据编号=d.单据编号
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code='QC_LINE_PATROL' AND s.doc_no=h.单据编号
                WHERE d.asp_user1=? AND d.mobile_request_id IS NOT NULL AND d.mobile_request_id=CONVERT(uniqueidentifier,?)
                """, actor, id);
        // 兼容按日聚合上线前仅在表头登记的首存请求。
        if (rows.isEmpty()) rows = jdbc.queryForList("""
                SELECT h.单据编号, h.mobile_payload_hash, h.asp_cancel, s.canceled, 1 AS 行号
                FROM dbo.qc_line_patrol_head h WITH (UPDLOCK,HOLDLOCK)
                LEFT JOIN dbo.yj_doc_status s ON s.panel_code='QC_LINE_PATROL' AND s.doc_no=h.单据编号
                WHERE h.asp_user1=? AND h.mobile_request_id IS NOT NULL AND h.mobile_request_id=CONVERT(uniqueidentifier,?)
                """, actor, id);
        if (rows.isEmpty()) return Map.of();
        var row = rows.getFirst();
        String no = text(row.get("单据编号"));
        if (no.isBlank() || "Y".equals(row.get("asp_cancel")) || "Y".equals(row.get("canceled"))
                || "Y".equals(row.get("removed")) || !hash.equals(text(row.get("mobile_payload_hash")))) {
            throw new IllegalStateException("巡线请求的内容已改变或原单已失效，请核对原单 " + no);
        }
        return Map.of("编号", no, "行号", row.get("行号"), "已存在", true);
    }

    private Map<String, Object> validatedRow(LocalDate day, Map<?, ?> input, Map<String, Object> source) {
        String wo = text(source.get("工单号"));
        String xc = text(source.get("工单行号"));
        String mold = text(source.get("工艺清单单号"));
        if (wo.isEmpty() || xc.isEmpty() || mold.isEmpty()) {
            throw new IllegalArgumentException("请选择工单行及对应的工艺清单");
        }
        var query = new MoldInspectionOrders.Query(PATROL, wo + "#" + xc, day, "", "", 1, 200);
        var matches = (List<?>) orders.page(query, false).get("list");
        var line = matches.stream().map(Map.class::cast).filter(r -> wo.equals(text(r.get("工单号")))
                        && xc.equals(text(r.get("工单行号")))).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("所选行不在该日可见的在产工单内"));
        Map<?, ?> standard = line;
        if (!mold.equals(text(line.get("工艺清单单号")))) {
            var options = (List<?>) line.get("可选工艺");
            standard = options.stream().map(Map.class::cast)
                    .filter(v -> mold.equals(text(v.get("工艺清单单号")))).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("工艺版本已失效，请重新选择工单行"));
        }
        var row = new LinkedHashMap<String, Object>();
        row.put("行号", 1);
        row.put("车间", line.get("生产车间"));
        for (var key : List.of("编号1", "型号1", "长度标准1", "内径标准1", "重量标准1")) {
            if (input.containsKey(key) && !text(input.get(key)).equals(text(standard.get(key)))) {
                throw new IllegalArgumentException("工艺标准已变化，请重新核对 " + key);
            }
            row.put(key, standard.get(key));
        }
        var readings = List.of("长度实测1", "内径实测1", "重量实测1", "两液密度",
                "表面状态", "跌落强度", "抗压强度", "结果判定");
        if (readings.stream().allMatch(key -> text(input.get(key)).isBlank()))
            throw new IllegalArgumentException("请至少填写一项巡线实测或判定");
        for (var key : readings) {
            if (input.containsKey(key)) row.put(key, input.get(key));
        }
        String time=text(input.get("巡线时间"));
        if (!time.isEmpty() && !time.startsWith(day+" ")) throw new IllegalArgumentException("巡线时间与单据日期不一致");
        row.put("巡线时间",time.isEmpty()? day+" "+java.time.LocalTime.now().withSecond(0).withNano(0) : time);
        row.put("巡线人员",input.get("巡线人员"));
        return row;
    }

    private String hash(Map<String, Object> form, Map<String, Object> source) {
        try {
            byte[] bytes = mapper.writer().with(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
                    .writeValueAsBytes(List.of(form, source));
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (JsonProcessingException | NoSuchAlgorithmException e) {
            throw new IllegalStateException("巡线请求校验失败", e);
        }
    }
}
