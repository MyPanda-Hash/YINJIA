package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.XsinterToleranceService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 标准库接口(可自行补充,不写死):规格书章节库(spec.section)/检验项目自定义(spec.test)等。
 * yj_std_lib(lib_code, item_code, content):条目正文为纯文本或 JSON,按 lib+item 分组;
 * 读取需登录,新增/停用记录操作人(asp_user1)。
 */
@RestController
@RequestMapping("/api/stdlib")
public class StdLibController {

    private final JdbcTemplate jdbc;
    private final XsinterToleranceService tolerances;

    /** 兼容直接构造的旧标准库探针。没有权限上下文时禁止访问 X 烧结公差。 */
    public StdLibController(JdbcTemplate jdbc) {
        this(jdbc, new XsinterToleranceService(jdbc, null));
    }

    @Autowired
    public StdLibController(JdbcTemplate jdbc, XsinterToleranceService tolerances) {
        this.jdbc = jdbc;
        this.tolerances = tolerances;
    }

    /**
     * 条目列表:GET /api/stdlib/list?lib=spec.section&item=1.适用范围(item 缺省=整库)。
     * all=1 时连**停用**条目一起返回并下发 enabled —— 维护界面要靠它显示灰显条目并恢复启用;
     * 默认(不带 all)只给 enabled=1,即下拉候选,停用条目不得出现在业务选择里。
     */
    @GetMapping("/list")
    public ApiResult<List<Map<String, Object>>> list(@RequestParam String lib,
                                                     @RequestParam(required = false) String item,
                                                     @RequestParam(required = false) String all) {
        boolean includeDisabled = all != null && !all.isBlank() && !"0".equals(all) && !"false".equalsIgnoreCase(all);
        if (tolerances.isToleranceLibrary(lib)) return ApiResult.ok(tolerances.list(lib, item, includeDisabled));
        // ⚠ seq 必须在 SELECT 里:下面 ORDER BY 用它,而**调用方也要用**它自行重排 ——
        //   `ORDER BY item_code, seq` 在"单条 item_code"的库里会退化成字母序(如 asm.proc 的
        //   裸棒/机器包布/复合半成品/成品 会按拼音倒过来),设计序只能由前端按 seq 恢复。
        StringBuilder sql = new StringBuilder(
                "SELECT id, lib_code AS lib, item_code AS item, content, enabled, seq FROM yj_std_lib WHERE lib_code = ?");
        if (!includeDisabled) {
            sql.append(" AND enabled = 1");
        }
        Object[] args;
        if (item != null && !item.isBlank()) {
            sql.append(" AND item_code = ? ORDER BY seq, id");
            args = new Object[]{lib, item};
        } else {
            sql.append(" ORDER BY item_code, seq, id");
            args = new Object[]{lib};
        }
        return ApiResult.ok(jdbc.queryForList(sql.toString(), args));
    }

    /** 新增条目:POST {lib, item, content} —— 当前登录人记录。 */
    @PostMapping("/add")
    public ApiResult<Map<String, Object>> add(@RequestBody Map<String, Object> body) {
        String username = currentUsername();
        String lib = str(body.get("lib"));
        String item = str(body.get("item"));
        String content = str(body.get("content"));
        if (lib.isBlank() || item.isBlank() || content.isBlank()) {
            return ApiResult.error(400, "lib/item/content 不能为空");
        }
        if (content.length() > 4000) {
            return ApiResult.error(400, "内容过长(≤4000 字)");
        }
        tolerances.checkAdd(lib, item, content);
        // seq 必须给值:INSERT 不写 seq 时该列为 NULL,而所有读取路径都是 ORDER BY seq,...
        // —— NULL 在 SQL Server 的升序里排**最前**,于是用户新加的条目会窜到下拉第一项、
        //    把「每批次/裸棒」这类业务首项挤下去(2026-10-29 实测:新增「自动化测试形态」后
        //    seq=0,直接排在 裸棒(seq=10) 前面)。
        // 取「当前库最大 seq + 10」⇒ 新条目一律排在末尾,与「先有后无」的直觉一致;
        // 空库(MAX 为 NULL)时从 10 起。
        Integer nextSeq = jdbc.queryForObject(
                "SELECT ISNULL(MAX(seq), 0) + 10 FROM yj_std_lib WHERE lib_code = ?", Integer.class, lib);
        jdbc.update("INSERT INTO yj_std_lib (lib_code, item_code, content, seq, asp_user1, asp_time1) VALUES (?,?,?,?,?,SYSDATETIME())",
                lib, item, content, nextSeq == null ? 10 : nextSeq, username);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        return ApiResult.ok(out);
    }

    /** 停用条目(软删):POST {id}。 */
    @PostMapping("/remove")
    public ApiResult<Map<String, Object>> remove(@RequestBody Map<String, Object> body) {
        return setEnabled(body, 0);
    }

    /**
     * 编辑条目正文:POST {id, content} —— 只改标准库条目本身。
     * 面板勾选录入时存的是**文本内容**(单据列不存条目 id),所以改库条目**不会**改到历史单据,
     * 这正是"不污染已录入数据"的口径;改完只影响以后的勾选候选。
     * content 允许纯文本或 JSON(spec.test/insp.plan 存结构化 JSON,原样往返不解析)。
     */
    @PostMapping("/update")
    public ApiResult<Map<String, Object>> update(@RequestBody Map<String, Object> body) {
        String username = currentUsername();
        Object id = body.get("id");
        if (!(id instanceof Number n)) {
            return ApiResult.error(400, "id 无效");
        }
        String content = str(body.get("content"));
        if (content.isBlank()) {
            return ApiResult.error(400, "内容不能为空");
        }
        if (content.length() > 4000) {
            return ApiResult.error(400, "内容过长(≤4000 字)");
        }
        if (!tolerances.checkWrite(n, content)) return ApiResult.error(404, "条目不存在");
        int rows = jdbc.update("UPDATE yj_std_lib SET content = ?, asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                content, username, n.intValue());
        if (rows == 0) {
            return ApiResult.error(404, "条目不存在");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("id", n.intValue());
        out.put("content", content);
        return ApiResult.ok(out);
    }

    /** 恢复启用:POST {id}(停用是软删,可救回)。 */
    @PostMapping("/enable")
    public ApiResult<Map<String, Object>> enable(@RequestBody Map<String, Object> body) {
        return setEnabled(body, 1);
    }

    /**
     * 彻底删除:POST {id} —— 物理删除条目行(与「停用」相对:停用可恢复,彻底删除不可)。
     * 已录入单据存的是内容文本(不存条目 id),删除条目不影响历史单据——与停用同一"不污染"口径。
     */
    @PostMapping("/destroy")
    public ApiResult<Map<String, Object>> destroy(@RequestBody Map<String, Object> body) {
        Object id = body.get("id");
        if (!(id instanceof Number n)) {
            return ApiResult.error(400, "id 无效");
        }
        if (!tolerances.checkWrite(n, null)) return ApiResult.error(404, "条目不存在");
        int rows = jdbc.update("DELETE FROM yj_std_lib WHERE id = ?", n.intValue());
        if (rows == 0) {
            return ApiResult.error(404, "条目不存在");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("id", n.intValue());
        return ApiResult.ok(out);
    }

    private ApiResult<Map<String, Object>> setEnabled(Map<String, Object> body, int enabled) {
        String username = currentUsername();
        Object id = body.get("id");
        if (!(id instanceof Number n)) {
            return ApiResult.error(400, "id 无效");
        }
        if (!tolerances.checkWrite(n, null)) return ApiResult.error(404, "条目不存在");
        int rows = jdbc.update("UPDATE yj_std_lib SET enabled = ?, asp_user2 = ?, asp_time2 = SYSDATETIME() WHERE id = ?",
                enabled, username, n.intValue());
        if (rows == 0) {
            return ApiResult.error(404, "条目不存在");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("id", n.intValue());
        out.put("enabled", enabled);
        return ApiResult.ok(out);
    }

    private String currentUsername() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "" : String.valueOf(auth.getName());
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }
}
