package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** X 烧结内、外径公差各自以 seq=0 标记默认项，其余候选使用正序号。 */
@Service
public class XsinterToleranceService {
    private static final String OUTER = "xsinter.od.tol";
    private static final String INNER = "xsinter.id.tol";
    private static final Set<String> LIBS = Set.of(OUTER, INNER);
    private final JdbcTemplate jdbc;
    private final PanelPermissionService permissions;

    public XsinterToleranceService(JdbcTemplate jdbc, PanelPermissionService permissions) {
        this.jdbc = jdbc;
        this.permissions = permissions;
    }

    private record Option(int id, boolean active, boolean canceled, boolean selected, String content) {}

    private void requireAccess(boolean write) {
        if (permissions == null) throw new AccessDeniedException("缺少 X 烧结权限上下文");
        permissions.requirePanelView("RD_X_SINTER");
        if (write) permissions.requireButton("RD_X_SINTER", "保存");
    }

    /** 避免大小写、全角或尾部空格与 SQL Server 比较结果不同。普通 ASCII 库名无需查库。 */
    public boolean isToleranceLibrary(String lib) {
        if (LIBS.stream().anyMatch(code -> code.equalsIgnoreCase(lib.strip()))) return true;
        if (lib.matches("[a-zA-Z0-9._-]+")) return false;
        return jdbc.queryForObject("SELECT CASE WHEN ? IN (?,?) THEN 1 ELSE 0 END",
                Integer.class, lib, OUTER, INNER) == 1;
    }

    public List<Map<String, Object>> list(String lib, String item, boolean includeDisabled) {
        requireAccess(false);
        if (item != null && !item.isBlank() && !"默认".equals(item)) return List.of();
        return jdbc.queryForList("""
                SELECT id, lib_code AS lib, item_code AS item, content, enabled, seq
                FROM dbo.yj_std_lib WHERE lib_code=? AND item_code=N'默认'
                AND ISNULL(asp_cancel,'N')<>'Y' AND (enabled=1 OR ?=1) ORDER BY seq,id
                """, lib, includeDisabled ? 1 : 0);
    }

    public void checkAdd(String lib, String item, String content) {
        if (!isToleranceLibrary(lib)) return;
        requireAccess(true);
        if (!LIBS.contains(lib) || !"默认".equals(item)) throw new IllegalArgumentException("无效的公差库或条目组");
        checkContent(content);
    }

    /** 通用编辑、停用、启用、删除只传 id。按主键确认真实归属，不能信任请求附带的库名。 */
    public boolean checkWrite(Number id, String content) {
        var rows = jdbc.queryForList("""
                SELECT item_code, asp_cancel, CASE WHEN lib_code IN (?,?) THEN 1 ELSE 0 END AS protected_lib
                FROM dbo.yj_std_lib WHERE id=?
                """, OUTER, INNER, id.intValue());
        if (rows.isEmpty()) return false;
        var row = rows.getFirst();
        if (Integer.valueOf(0).equals(row.get("protected_lib"))) return true;
        requireAccess(true);
        if (!(id instanceof Integer) || !"默认".equals(row.get("item_code"))
                || "Y".equalsIgnoreCase(String.valueOf(row.get("asp_cancel"))))
            throw new IllegalArgumentException("无效的公差条目");
        if (content != null) checkContent(content);
        return true;
    }

    private static void checkContent(String content) {
        if (content.isBlank() || content.length() > 20) throw new IllegalArgumentException("公差须为 1 至 20 个字符");
    }

    @Transactional
    public void setDefault(String lib, int id, boolean clear) {
        requireAccess(true);
        if (!LIBS.contains(lib)) throw new IllegalArgumentException("请选择 X 烧结内径或外径公差库");

        // 锁住同一库的整组候选，包含已停用的旧默认，避免两人同时设置不同条目。
        var options = jdbc.query("""
                SELECT id, enabled, CASE WHEN asp_cancel='Y' THEN 1 ELSE 0 END,
                       CASE WHEN seq=0 THEN 1 ELSE 0 END, content
                FROM dbo.yj_std_lib WITH (UPDLOCK,HOLDLOCK)
                WHERE lib_code=? AND item_code=N'默认'
                """, (rs, i) -> new Option(rs.getInt(1), rs.getInt(2) == 1,
                rs.getBoolean(3), rs.getBoolean(4), rs.getString(5)), lib);
        var target = options.stream().filter(row -> row.id() == id).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("条目不属于该公差库"));
        if (target.canceled()) throw new IllegalArgumentException("公差条目已作废");
        if (clear && !target.selected()) throw new IllegalStateException("默认公差已变更，请刷新后重试");
        if (!clear && !target.active()) throw new IllegalArgumentException("停用的公差不能设为默认值");
        if (!clear) checkContent(target.content());

        // 取消只认客户端看到的那一行。换默认时一并重置停用条目的标记，恢复启用后仍只有一个默认值。
        String user = SecurityContextHolder.getContext().getAuthentication().getName();
        int changed = jdbc.update("""
                UPDATE dbo.yj_std_lib
                SET seq=CASE WHEN id=? AND ?=0 THEN 0 ELSE 10 END, asp_user2=?, asp_time2=SYSDATETIME()
                WHERE lib_code=? AND item_code=N'默认' AND (id=? OR (?=0 AND ISNULL(seq,0)<=0))
                """, id, clear ? 1 : 0, user, lib, id, clear ? 1 : 0);
        if (changed < 1) throw new IllegalStateException("公差条目已变更，请刷新后重试");
    }
}
