package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.yinjia.mes.service.MoldInspectionOrders.FIRST;
import static com.yinjia.mes.service.MoldStandards.text;

/** 人工按工单行开首件、取工艺。与自动预建共用来源、标准和工单行锁。 */
@Service
public class FirstInspectionService {
    private final JdbcTemplate jdbc;
    private final MoldInspectionOrders orders;
    private final PanelPermissionService permissions;
    private final PanelRegistry registry;
    private final ButtonService buttons;

    public FirstInspectionService(JdbcTemplate jdbc, MoldInspectionOrders orders, PanelPermissionService permissions,
                                  PanelRegistry registry, ButtonService buttons) {
        this.jdbc = jdbc;
        this.orders = orders;
        this.permissions = permissions;
        this.registry = registry;
        this.buttons = buttons;
    }

    public Map<String, Object> fromMold(String productCode, String moldProcNo) {
        permissions.requirePanelView(FIRST);
        String code = text(productCode);
        if (code.isBlank()) throw new IllegalArgumentException("请先填写产品编码");
        FirstInspItems.Result result = FirstInspItems.load(jdbc, code, moldProcNo);
        var head = new LinkedHashMap<>(result.head());
        head.put("产品编码", code);
        head.put("展示编号", MoldStandards.rodCode(code));
        var out = new LinkedHashMap<String, Object>();
        out.put("productCode", code);
        out.put("moldProcNo", result.docNo());
        out.put("head", head);
        out.put("columns", result.columns());
        out.put("rows", result.rows());
        out.put("可选工艺", result.options());
        return out;
    }

    @Transactional
    public Map<String, Object> fromLine(String woNo, int xc, String requestedMold, String seenNo) {
        permissions.requirePanelView(FIRST);
        LocalDate today = LocalDate.now();
        String scope = orders.scope("");
        // 先单独取得对应行的更新锁，再读取今日单据。启用行版本控制时同一语句中的关联子查询
        // 可能仍使用等待前的快照，导致两次点击都认为没有今日首件。
        var ids = jdbc.queryForList("""
                SELECT p.id FROM dbo.plang p WITH (UPDLOCK,ROWLOCK)
                WHERE p.pl_no=? AND p.pl_xc=? AND ISNULL(p.asp_cancel,'N')<>'Y'
                """, Long.class, woNo, xc);
        if (ids.size() != 1) throw new IllegalArgumentException("无法唯一确定生产工单行");
        var lines = jdbc.queryForList("""
                SELECT TOP 1 p.dm,p.mc,p.scx,p.khdm AS 客户代码,dk.mc AS 客户名称,
                       p.批次号,p.成型配方单号,ws.生产车间,td.单据编号 AS 已有单号
                FROM dbo.plang p
                LEFT JOIN dbo.dm_kh dk ON dk.dm=p.khdm
                CROSS JOIN (SELECT CAST(? AS date) AS dt) d
                CROSS APPLY (SELECT p.scx AS 生产线) ln
                """ + MoldInspectionOrders.SHOP + MoldInspectionOrders.FIRST_TODAY
                + " WHERE p.id=? AND ISNULL(p.asp_cancel,'N')<>'Y'"
                + " AND " + PlangClose.notClosed("p") + " AND " + PlangDone.notDone("p")
                + " AND (?=N'' OR ws.生产车间=?)", today, ids.getFirst(), scope, scope);
        if (lines.isEmpty()) {
            throw new IllegalArgumentException("工单行无权访问、不存在、已作废、已完工或已结案");
        }
        var line = lines.getFirst();
        String existing = text(line.get("已有单号"));
        if (reuseToday(seenNo, existing)) return created(existing, true);
        permissions.requireButton(FIRST, "新增");
        String product = text(line.get("dm"));
        String pinned = text(line.get("成型配方单号"));
        var choice = MoldInspectionSource.find(jdbc, product, pinned);
        if (!requestedMold.isEmpty() && !requestedMold.equals(choice.selected().number())) {
            var selected = choice.options().stream().filter(m -> requestedMold.equals(m.number())).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("所选工艺与工单不匹配或已失效，请刷新候选"));
            choice = new MoldInspectionSource.Choice(selected, List.of());
        }
        if (choice.selected().number().isEmpty()) {
            if (!pinned.isEmpty()) throw new IllegalArgumentException("工单已关联的工艺清单已失效，请核对来源");
            if (!choice.options().isEmpty()) throw new IllegalArgumentException("存在多份工艺，请选择工艺清单");
        }
        var items = FirstInspItems.fromSource(choice, product);
        var head = new LinkedHashMap<String, Object>(items.head());
        head.put("单据日期", today.toString());
        head.put("检验日期", today.toString());
        head.put("工单号", woNo);
        head.put("工单行号", xc);
        head.put("工序", "成型");
        head.put("产品编码", product);
        head.put("产品名称", text(line.get("mc")));
        if (!text(line.get("scx")).isEmpty()) head.put("生产线", line.get("scx"));
        for (String key : List.of("批次号", "客户代码", "客户名称", "生产车间")) {
            if (!text(line.get(key)).isEmpty()) head.put(key, line.get(key));
        }
        // 检验员由已有保存逻辑取当前登录人，不覆盖手工签名。
        head.put("detail", Map.of("items", items.rows()));
        var saved = buttons.save(registry.panel(FIRST), head, false);
        return created(text(saved.get("编号")), false);
    }

    static boolean reuseToday(String seenNo, String existing) {
        // 旧客户端未传已有单号，沿用打开原单的行为。新客户端以看到的最新单号为准，
        // 在工单行锁内比较，防止双击或超时重试另开第二张，也不把其他人的新单当成自己的。
        if (seenNo == null && !existing.isEmpty()) return true;
        if (seenNo != null && !seenNo.equals(existing))
            throw new IllegalStateException("今日首件已变化，请刷新工单列表后核对");
        return false;
    }

    private static Map<String, Object> created(String no, boolean existed) {
        return Map.of("编号", no, "gotoPanel", FIRST, "已存在", existed);
    }
}
