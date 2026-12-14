package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.FinishBinService;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.Map;

@RestController
@RequestMapping("/api/px/finishBin")
public class FinishBinController {
    private final FinishBinService bins;
    private final PanelPermissionService perm;
    public FinishBinController(FinishBinService bins,PanelPermissionService perm) {
        this.bins=bins;
        this.perm=perm;
    }

    @GetMapping("/receipt")
    public ApiResult<Map<String,Object>> receipt(@RequestParam String no) {
        perm.requirePanelView("FINISH_IN");
        perm.requireAnyPerm("FINISH_IN","仓位分单","add","modify");
        return ApiResult.ok(bins.receipt(no));
    }

    @GetMapping("/{action:pick|move}")
    public ApiResult<Map<String,Object>> scan(@PathVariable String action,@RequestParam String q) {
        boolean pick="pick".equals(action);
        perm.requirePanelView(pick?"FINISH_PICK":"FINISH_MOVE");
        return ApiResult.ok(bins.scan(q,pick));
    }

    @PostMapping("/{action:pick|move|allocate}")
    public ApiResult<Map<String,Object>> submit(@PathVariable String action,@RequestBody FinishBinService.Job job,Principal user) {
        String panel=switch(action) { case "pick"->"FINISH_PICK"; case "move"->"FINISH_MOVE"; default->"FINISH_IN"; };
        String type=switch(action) { case "pick"->"拣货"; case "move"->"移位"; default->"分仓"; };
        boolean reverse=job.原作业单号()!=null && !job.原作业单号().isBlank();
        if (reverse) {
            String recordPanel=switch(action) {
                case "pick" -> "FINISH_PICK_LOG";
                case "move" -> "FINISH_MOVE_LOG";
                default -> "FINISH_BIN";
            };
            if ("allocate".equals(action)) panel=recordPanel;
            else perm.requirePanelView(recordPanel);
        }
        perm.requirePanelView(panel);
        if (reverse) perm.requireAnyPerm(panel,"撤销作业","del");
        else if ("allocate".equals(action)) perm.requireAnyPerm(panel,"仓位分单","add","modify");
        else perm.requireAnyPerm(panel,type,"add");
        try {
            return ApiResult.ok(bins.commit(type,job,user.getName()));
        } catch (FinishBinService.Shortage warning) {
            // 事务已回滚，旧客户端不能把待确认误判为提交成功。
            var result=ApiResult.<Map<String,Object>>fail(409,"仓位库存不足，请核对差额");
            result.setData(Map.of("待确认差额",warning.details()));
            return result;
        }
    }
}
