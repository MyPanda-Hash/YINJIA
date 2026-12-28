package com.yinjia.mes.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;

/** 只保存烧结工艺清单的计算输入，纸面配方、计算结果和审批状态仍由各自原流程维护。 */
@Service
public class MoldRecipeInputsService {
    public enum Sheet {
        MOLD("RD_MOLD_PROC", "dbo.rd_mold_proc_head"),
        X_SINTER("RD_X_SINTER", "dbo.rd_x_sinter_head");

        final String panel, table;
        Sheet(String panel, String table) {
            this.panel = panel;
            this.table = table;
        }
    }
    private static final int MAX_LENGTH = 256 * 1024;
    private static final ObjectReader JSON = new ObjectMapper().reader()
            .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
            .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    private static final String LIVE = " WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y'";

    private final JdbcTemplate jdbc;
    private final PanelPermissionService perm;
    private final ButtonService buttons;

    public MoldRecipeInputsService(JdbcTemplate jdbc, PanelPermissionService perm, ButtonService buttons) {
        this.jdbc = jdbc;
        this.perm = perm;
        this.buttons = buttons;
    }

    @JsonInclude(JsonInclude.Include.ALWAYS)
    public record Inputs(String content) {}

    public Inputs read(Sheet sheet, String docNo) {
        perm.requirePanelView(sheet.panel);
        return load(sheet, number(docNo), false);
    }

    @Transactional
    public Inputs save(Sheet sheet, String docNo, String content, String previous) {
        perm.requirePanelView(sheet.panel);
        perm.requireButton(sheet.panel, "保存");
        String no = number(docNo);
        validate(sheet, content);
        if (previous != null && previous.length() > MAX_LENGTH)
            throw new IllegalArgumentException("上次读取的配方计算参数过长");

        // 与整单编辑保持相同的锁顺序，状态行尚未生成时也锁住对应键范围。
        Inputs original = load(sheet, no, true);
        var states = jdbc.queryForList("SELECT * FROM dbo.yj_doc_status WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE panel_code=? AND doc_no=?", sheet.panel, no);
        String state = QueryService.docStatus(sheet.panel, states.isEmpty() ? null : states.getFirst());
        if (!"草稿".equals(state) && !"修改中".equals(state))
            throw new IllegalStateException("只能在草稿或修改中保存配方计算参数");
        var edit = buttons.devFileEditState(sheet.panel, no);
        if (!Boolean.TRUE.equals(edit.get("canEdit")))
            throw new AccessDeniedException(String.valueOf(edit.getOrDefault("reason", "没有编辑权限")));
        if (!Objects.equals(previous, original.content()))
            throw new IllegalStateException("配方计算参数已更新，请重新读取后再保存");

        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getName() == null || auth.getName().isBlank())
            throw new AccessDeniedException("请登录后再保存");
        int changed = jdbc.update("UPDATE " + sheet.table + " SET 配方计算参数=?,asp_user2=?,asp_time2=SYSDATETIME()"
                + LIVE, content, auth.getName(), no);
        if (changed != 1) throw new IllegalStateException("单据已变化，请重新读取");
        Inputs stored = load(sheet, no, false);
        if (!content.equals(stored.content())) throw new IllegalStateException("配方计算参数保存后核对失败");
        return stored;
    }

    private Inputs load(Sheet sheet, String no, boolean lock) {
        // 整单作废可能只改状态表。写入时由后续加锁的 docStatus 统一判断。
        String select = "SELECT 配方计算参数 FROM " + sheet.table;
        String sql = lock ? select + " WITH (UPDLOCK,HOLDLOCK)" + LIVE
                : select + LIVE + " AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status"
                + " WHERE panel_code=? AND doc_no=? AND canceled='Y')";
        var rows = jdbc.query(sql, (rs, i) -> new Inputs(rs.getString(1)),
                lock ? new Object[]{no} : new Object[]{no, sheet.panel, no});
        if (rows.size() != 1) throw new IllegalStateException("未找到唯一有效的烧结工艺清单");
        return rows.getFirst();
    }

    private static String number(String docNo) {
        if (docNo == null || docNo.isBlank() || docNo.length() > 128)
            throw new IllegalArgumentException("请提供有效的单据编号");
        return docNo.trim();
    }

    // 校验仅检查版本与输入结构，直接保存原串，空串、零、小数末尾的零和行顺序都保留。
    private static void validate(Sheet sheet, String content) {
        if (content == null || content.isBlank() || content.length() > MAX_LENGTH) throw invalid();
        JsonNode root;
        try {
            root = JSON.readTree(content);
        } catch (JsonProcessingException e) {
            throw invalid();
        }
        if (root == null || !root.isObject() || !root.path("version").isInt()
                || root.path("version").intValue() != 1) throw invalid();
        if (sheet == Sheet.X_SINTER) {
            if (root.size() != 3) throw invalid();
            fields(root.path("form"), "rodOuter", "rodInner", "shipLength", "dieOutlet", "rodDiameter",
                    "granuleFactor", "lengthFix", "densLow", "densHigh");
            JsonNode slots = root.path("rows");
            if (!slots.isArray() || slots.size() != 10) throw invalid();
            for (JsonNode slot : slots) fields(slot, "code", "name", "design");
            return;
        }
        if (root.size() != 6) throw invalid();
        text(root.path("workshop"));
        text(root.path("model"));
        fields(root.path("form"), "cavities", "conversion_ratio", "length_tol_low", "length_tol_high",
                "demold_low_factor", "demold_high_factor");
        JsonNode rows = root.path("rows");
        if (!rows.isArray() || rows.size() > 500) throw invalid();
        for (JsonNode row : rows) fields(row, "物料种类", "物料编号", "物料名称", "设计添加量");
        JsonNode moisture = root.path("moisture");
        if (!moisture.isArray() || moisture.size() != 10) throw invalid();
        moisture.forEach(MoldRecipeInputsService::text);
    }

    private static void fields(JsonNode node, String... keys) {
        if (!node.isObject() || node.size() != keys.length) throw invalid();
        for (String key : keys) text(node.path(key));
    }

    private static void text(JsonNode value) {
        if (!value.isTextual() || value.textValue().length() > 1024) throw invalid();
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("配方计算参数格式错误或超出长度限制");
    }
}
