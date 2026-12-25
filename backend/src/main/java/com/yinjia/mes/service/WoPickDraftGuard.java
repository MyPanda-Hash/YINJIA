package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/** 手机发料和退料已有独立台账，通用保存只能改备注等不影响数量和来源的信息。 */
@Service
public class WoPickDraftGuard {
    private final JdbcTemplate jdbc;

    public WoPickDraftGuard(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private enum Kind {
        OUT("bd_material_out", "bl_material_out", "wo_pick_round", "领料单号"),
        RET("bd_material_ret", "bl_material_ret", "wo_pick_return", "退料单号"),
        OTHER("bd_other_out", "bl_other_out", "wo_other_pick_issue", "出库单号");

        final String head, line, links, key;

        Kind(String head, String line, String links, String key) {
            this.head = head;
            this.line = line;
            this.links = links;
            this.key = key;
        }
    }

    /** 作废其他出库草稿释放待发数量，与车间撤回、仓库发料锁同一申请。直接其他领料没有关联行。 */
    public void lockOtherRequest(String no) {
        jdbc.queryForList("""
                SELECT h.id FROM dbo.wo_other_pick_issue i
                JOIN dbo.bd_other_pick h WITH (UPDLOCK,ROWLOCK) ON h.id=i.申请id
                WHERE i.出库单号=? AND i.asp_cancel=N'N'
                """,Long.class,no);
    }

    /** 在 ButtonService.callButton 的同一保存事务内比较落库值，覆盖单位规整、缺席行软删、字段别名等路径。 */
    public Runnable beforeSave(String panel, String no, List<Map<String, Object>> items) {
        Kind kind = switch (panel) {
            case "MATERIAL_OUT" -> Kind.OUT;
            case "MATERIAL_RET" -> Kind.RET;
            case "OTHER_OUT" -> Kind.OTHER;
            default -> null;
        };
        if (kind == null) return () -> {};
        var linked = jdbc.queryForList("SELECT TOP 1 id FROM dbo." + kind.links
                + " WHERE " + kind.key + " = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (linked.isEmpty()) {
            // 通用明细更新以 id 定位。保存另一张未关联的单时也不应把手机单的行挪过去。
            rejectBorrowedIds(kind, no, items);
            return () -> {};
        }
        var before = snapshot(kind, no);
        if (before.isEmpty()) throw new IllegalStateException("扫码单据 " + no + " 的原始明细缺失，请核对台账");
        return () -> {
            if (!before.equals(snapshot(kind, no))) {
                throw new IllegalStateException("扫码单据 " + no
                        + " 不可修改工单、领料类型、物料、单位、仓库、批号或数量。需要更正时请作废后重新扫码");
            }
        };
    }

    private List<Map<String, Object>> snapshot(Kind kind, String no) {
        if (kind == Kind.OTHER)
            return jdbc.queryForList("""
                    SELECT h.单据编号,h.部门,h.部门编码,l.id,l.存货编码,l.计量单位,l.数量,
                           l.仓库,l.仓库编码,ISNULL(l.批号,N'') AS 批号
                    FROM dbo.bd_other_out h WITH (UPDLOCK,ROWLOCK)
                    JOIN dbo.bl_other_out l WITH (UPDLOCK,ROWLOCK) ON l.单据编号=h.单据编号
                    WHERE h.单据编号=? AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(l.asp_cancel,'N')<>'Y'
                    ORDER BY l.id
                    """,no);
        String type = kind == Kind.OUT
                ? ", ISNULL(h.领料类型,N'') AS 领料类型,l.原物料编号,l.原物料名称,l.替代规则ID" : "";
        return jdbc.queryForList("""
                SELECT h.单据编号, h.加工单号, h.工单行号, ISNULL(h.仓库,N'') AS 表头仓库,
                       l.id, l.材料编码, l.计量单位, l.数量,
                       ISNULL(l.仓库,N'') AS 仓库, ISNULL(l.仓库编码,N'') AS 仓库编码, ISNULL(l.批号,N'') AS 批号 %s
                  FROM dbo.%s h WITH (UPDLOCK, ROWLOCK)
                  JOIN dbo.%s l WITH (UPDLOCK, ROWLOCK) ON l.单据编号 = h.单据编号
                 WHERE h.单据编号 = ? AND ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y'
                 ORDER BY l.id
                """.formatted(type, kind.head, kind.line), no);
    }

    private void rejectBorrowedIds(Kind kind, String no, List<Map<String, Object>> items) {
        List<Object> ids = items.stream().map(row -> row.get("id"))
                .filter(id -> id != null && !id.toString().isBlank()).distinct().toList();
        for (int i = 0; i < ids.size(); i += 500) {
            var args = new ArrayList<>(ids.subList(i, Math.min(i + 500, ids.size())));
            String marks = String.join(",", Collections.nCopies(args.size(), "?"));
            args.add(no);
            if (!jdbc.queryForList("SELECT TOP 1 l.id FROM dbo." + kind.line + " l"
                    + " JOIN dbo." + kind.links + " r ON r." + kind.key + " = l.单据编号"
                    + " WHERE l.id IN (" + marks + ") AND l.单据编号 <> ?"
                    + " AND ISNULL(r.asp_cancel,'N') <> 'Y'", args.toArray()).isEmpty()) {
                throw new IllegalStateException("不可将已有扫码台账的单据明细移至其他单据");
            }
        }
    }
}
