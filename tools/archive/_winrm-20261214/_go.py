"""#154 仅允许指定 SHA 与已复核的 7 条增量。换包前核对双库备份、哈希、对象、四单。"""
import argparse
import contextlib
import io
import re
import sys
import time

from _stage import (SHA, OLD, SCRIPTS, BASE, BACK, OUT, ROOT, DBS, before, stage,
                    check, deploy_src, digest, jar_info, query, require, server, sql_hashes)
import run_migrations

APP = r"C:\yinjia\app.jar"


def snapshot(s, log):
    lines = []
    before(s, lines.append)
    for row in lines:
        log(row)
    four = [r for r in lines if r.startswith("FOUR ")]
    require(len(four) == 2, "fourdoc")
    for db in DBS:
        checks = query(s, db, """SELECT TOP 0 d.源单编号,d.源单行号,d.仓位编码,d.基本数量,d.基本单位名称,
           h.业务类型,h.外部数据ID,h.单据状态 FROM dbo.bd_sale_out h JOIN dbo.bl_sale_out d ON h.单据编号=d.单据编号;
           SELECT TOP 0 d.基本单位名称,d.实收数量,d.仓库,h.ERP单号,h.工单行号,h.加工单号,h.是否已转ERP
           FROM dbo.bl_finish_in d JOIN dbo.bd_finish_in h ON h.单据编号=d.单据编号;
           SELECT TOP 0 物料编码 FROM dbo.qc_insp_rec;
           SELECT TOP 0 混料批次,工单行号,工单号,标记 FROM dbo.wo_mixing_list;
           SELECT TOP 0 erp_close_state,deleting,pending FROM dbo.yj_doc_status;
           SELECT TOP 0 self_audit FROM dbo.yj_form_approval;
           SELECT (SELECT COUNT(*) FROM dbo.yj_panel WHERE panel_code IN ('FINISH_BIN','FINISH_STOCK','FINISH_MOVE_LOG','FINISH_PICK_LOG')),
             (SELECT COUNT(*) FROM dbo.bs_wh WHERE 仓库编码='CP-02')""")
        require(checks.strip() == "0|1", "schema")
    return four


def backup(s, stamp, log):
    paths = []
    for db, prefix in zip(DBS, ["pre-deploy", "pre-deploy-test"]):
        path = rf"{BACK}\{prefix}-{stamp}.bak"
        out = s.ps(rf"""$ErrorActionPreference='Stop'
        if(Test-Path -LiteralPath '{path}') {{exit 1}}
        & sqlcmd -S localhost -E -b -Q "BACKUP DATABASE [{db}] TO DISK=N'{path}' WITH COPY_ONLY, FORMAT, INIT, CHECKSUM" *> $null
        if($LASTEXITCODE) {{exit 2}}
        & sqlcmd -S localhost -E -b -Q "RESTORE VERIFYONLY FROM DISK=N'{path}' WITH CHECKSUM" *> $null
        if($LASTEXITCODE) {{exit 3}}
        (Get-Item -LiteralPath '{path}').Length""", check=True)[1]
        require(out.isdigit() and int(out) > 0, "backup")
        log(f"VERIFIED {db} {path} {out}")
        paths.append(path)
    safety = rf"{BACK}\app-pre-{stamp}.jar"
    pre = s.ps(rf"""$ErrorActionPreference='Stop'
    if(Test-Path -LiteralPath '{safety}') {{exit 1}}
    Copy-Item -LiteralPath '{APP}' -Destination '{safety}'
    (Get-FileHash '{safety}' -Algorithm SHA256).Hash""", check=True)[1]
    require(pre == OLD, "old-jar")
    log("OLD-JAR " + safety + " " + pre)
    return paths


def migrate(s, src, log):
    # 文件已由部署器按精确提交下载，复用同一份字节，交 run_migrations.main 正式执行及登记。
    run_migrations.REMOTE_DIR = src + "\\tools"
    run_migrations.connect = lambda: s

    def verify_staged(conn, name, local):
        require(name in SCRIPTS and local == ROOT / "tools" / name, "unknown-script")
        return conn.ps(rf"(Get-FileHash -LiteralPath '{src}\tools\{name}' -Algorithm SHA256).Hash",
                       check=True)[1].lower() == digest(name)
    run_migrations.upload = verify_staged
    sys.argv = ["run_migrations.py"] + [str(ROOT / "tools" / n) for n in SCRIPTS]
    class Progress(io.StringIO):
        def write(self, line):
            if re.match(r"^\s*\[HSDZ_MES(?:_TEST)?\]", line):
                log(line.strip())
            return super().write(line)

    buf = Progress()
    with contextlib.redirect_stdout(buf):
        rc = run_migrations.main()
    require(rc == 0 and "FAIL" not in buf.getvalue(), "migrations")


def inspect_db(s, db, log):
    names = ",".join("'" + n + "'" for n in SCRIPTS)
    registered = query(s, db, f"SELECT script_name,content_hash FROM yj_schema_log WHERE script_name IN ({names})")
    require(set(registered.splitlines()) == {n + "|" + digest(n) for n in SCRIPTS}, "registration")
    counts = query(s, db, """SELECT (SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM yj_panel),
      (SELECT COUNT(*) FROM yj_field), (SELECT COUNT(*) FROM sys.tables WHERE name IN
       ('wo_mix_job_head','wo_mix_job_detail','wo_mix_weigh','wo_frame_label','wo_carb_batch',
       'wo_finish_label_head','wo_finish_label_detail','bs_finish_bin_scope','bd_finish_bin','bl_finish_bin')),
      (SELECT COUNT(*) FROM sys.views WHERE name IN ('v_finish_demand','v_finish_jobs','v_finish_position',
       'v_finish_stage','v_finish_receipt','v_finish_stock','v_finish_bin_head','v_finish_bin_detail',
       'v_finish_pick_log','v_finish_move_log')),
      (SELECT COUNT(*) FROM yj_field WHERE panel_code IN ('FINISH_BIN','FINISH_PICK_LOG','FINISH_MOVE_LOG','FINISH_STOCK')),
      (SELECT COUNT(*) FROM yj_field WHERE panel_code='QC_TC_IN' AND label=N'物料编码' AND visible=1 AND hidden=0),
      (SELECT COUNT(*) FROM bs_finish_bin_scope WHERE 仓库编码='CP-02' AND asp_cancel='N'),
      (SELECT COUNT(*) FROM yj_role_panel WHERE panel_code='WO_BOM_SHEET' AND perms LIKE '%print%'),
      (SELECT COUNT(*) FROM wo_mix_job_head),(SELECT COUNT(*) FROM wo_mix_job_detail),
      (SELECT COUNT(*) FROM yj_form_approval),COL_LENGTH('dbo.yj_form_approval','self_audit');
      SELECT TOP 0 * FROM dbo.v_finish_stock; SELECT TOP 0 物料编码 FROM dbo.qc_tc_in;
      SELECT TOP 0 码文 FROM dbo.wo_finish_label_detail;""")
    log(f"DB {db} HASHES 7/7 {counts}")
    c = [int(v) for v in counts.split("|")]
    require(c[0:2] == [978, 178] and c[3:8] == [10, 10, 70, 1, 1] and c[8] and c[-1], "db-check")
    return query(s, db, """SELECT COUNT(*),CHECKSUM_AGG(BINARY_CHECKSUM(*)) FROM yj_field
            WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN')""")


def smoke(s, log, *, workshop=False, approval=False, materials=False):
    # 使用服务器回环地址，凭据不离开已加密的部署会话，只记录状态。
    srv = s.cfg["server"]
    user = srv["app_user"].replace("'", "''")
    pw = srv["app_pass"].replace("'", "''")
    # WinRM 编码后的命令有长度上限，仅发送本次需要的专项检查。
    approval_check = r"""
        # 先预热元数据，再请求空表单。取锁后即由客户必填校验终止，未取单号、未写业务表。
        $c=Invoke-RestMethod "$api/px/getPanelConfig?panelCode=RD_APPROVAL" -Headers $h -TimeoutSec 15
        if ($c.code -ne 200 -or !$c.data.metadata) {exit 8}
        $body=@{panelCode='RD_APPROVAL';buttonName='保存';formData=@{}}|ConvertTo-Json -Compress
        $client=New-Object Net.WebClient
        try {
          $client.Headers['Authorization']=$h.Authorization
          $client.Headers['Content-Type']='application/json; charset=utf-8'
          $raw=$client.UploadData("$api/px/callButton",'POST',[Text.Encoding]::UTF8.GetBytes($body))
          exit 9
        } catch [Net.WebException] {
          $resp=$_.Exception.Response
          if (!$resp -or [int]$resp.StatusCode -ne 400) {exit 10}
          $reader=[IO.StreamReader]::new($resp.GetResponseStream(), [Text.Encoding]::UTF8)
          try { $v=$reader.ReadToEnd() | ConvertFrom-Json } finally {$reader.Dispose();$resp.Dispose()}
          if ($v.code -ne 400 -or $v.message -ne '请先选择有客户编码的客户') {exit 11}
          Write-Output "$f RD_APPROVAL LOCK-OK CUSTOMER-VALIDATION 400"
        } finally {$client.Dispose()}
    """ if approval else ""
    workshop_check = r"""
        foreach ($p in 'QC_FIRST_INSP','QC_LINE_PATROL') {
          $q=Invoke-RestMethod "$api/qc/mold/woLines?panelCode=$p&pageSize=1" -Headers $h -TimeoutSec 30
          if ($q.code -ne 200 -or $null -eq $q.data.totalSize) {exit 5}
          Write-Output "$f $p OK"
        }
        $web=Invoke-WebRequest -UseBasicParsing "$api/px/woBomSheet/scheduled" -Method Post -ContentType 'application/json' -Body '{}' -Headers $h -TimeoutSec 45
        $raw=[Text.Encoding]::UTF8.GetString($web.RawContentStream.ToArray())
        $q=$raw | ConvertFrom-Json
        Write-Output "$f SCHEDULED HTTP=$($web.StatusCode) CODE=$($q.code) DEFAULT_KEY=$($web.Content.Contains('工单行数')) UTF8_KEY=$($raw.Contains('工单行数'))"
        if ($q.code -ne 200 -or $null -eq $q.data.'工单行数' -or $null -eq $q.data.'汇总') {exit 6}
        Write-Output "$f SCHEDULED-BOM-OK"
        $q=Invoke-RestMethod "$api/px/woBomSheet/lines?orderNo=CHECK-ONLY-160" -Headers $h -TimeoutSec 15
        if ($q.code -ne 200 -or $null -eq $q.data.list) {exit 7}
        Write-Output "$f BOM-LINES-OK"
    """ if workshop else ""
    material_check = r"""
        foreach ($p in 'MIX_SUBSTITUTE','RD_PROD_INFO','RD_APPROVAL','QC_SCY','QC_INSP_REQ') {
          $c=Invoke-RestMethod "$api/px/getPanelConfig?panelCode=$p" -Headers $h -TimeoutSec 20
          if ($c.code -ne 200 -or !$c.data.metadata) {exit 12}
          Write-Output "$f $p OK"
        }
        foreach ($p in 'QC_INSP_REC_DETAIL','QC_SELF_INSP_REC_DETAIL') {
          $q=Invoke-RestMethod "$api/qc/materialSummary?panelCode=$p" -Headers $h -TimeoutSec 30
          if ($q.code -ne 200 -or $null -eq $q.data) {exit 13}
          Write-Output "$f $p SUMMARY-OK"
        }
    """ if materials else ""
    result = s.ps(rf"""$ErrorActionPreference='Stop'
    $api='http://127.0.0.1:8090/api'
    foreach ($f in 'YJ','YJ_TEST') {{
      $b=@{{userName='{user}';password='{pw}';factory=$f}}|ConvertTo-Json -Compress
      $r=Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json' -Body $b -TimeoutSec 12
      if (!$r.data.token -or $r.data.user.factory -ne $f) {{exit 2}}
      $h=@{{Authorization=('Bearer '+$r.data.token)}}
      Write-Output "$f LOGIN-OK"
      {approval_check}
      foreach ($p in 'QC_TC_IN','FINISH_STOCK','FINISH_BIN','PU_ORDER') {{
        $c=Invoke-RestMethod "$api/px/getPanelConfig?panelCode=$p" -Headers $h -TimeoutSec 15
        if ($c.code -ne 200 -or !$c.data.metadata) {{exit 3}}
        Write-Output "$f $p OK"
      }}
      $b=@{{page=1;line=0;key=''}}|ConvertTo-Json -Compress
      $t=Invoke-RestMethod "$api/px/productionTrace/search" -Headers $h -ContentType 'application/json' -Method Post -Body $b -TimeoutSec 30
      if ($t.code -ne 200 -or $null -eq $t.data.total) {{exit 4}}
      Write-Output "$f TRACE-OK"
      {workshop_check}
      {material_check}
    }}""")
    log(result[1])
    require(result[0] == 0 and result[1].count("TRACE-OK") == 2, "api-" + str(result[0]))
    if approval:
        require(result[1].count("RD_APPROVAL LOCK-OK") == 2, "approval-check")
    if materials:
        require(result[1].count("SUMMARY-OK") == 4, "summary-check")


def pending(doc, sha):
    raw = doc.read_bytes()
    nl = b"\r\n" if b"\r\n" in raw else b"\n"
    require(raw.count(b"| 153 | 2026-12-14 20:49") == 1 and
            nl + b"| 154 |" not in raw and nl + b"## 154 " not in raw, "ledger")
    offset = raw.index(nl, raw.index(b"| 153 | 2026-12-14 20:49"))
    row = (f"| 154 | {time.strftime('%Y-%m-%d %H:%M')} | `WinRM --ref {SHA[:9]}` / `{sha[:8]}…` "
           "| 增量（库+jar） | 7 | `index-CF1Al8Pn.js` / `C98567B9…` "
           "| 待回填 | 971 → 待回填 | 174 → 待回填 | 待执行 | 待回填 |")
    require(raw == doc.read_bytes(), "concurrent-ledger")
    doc.write_bytes(raw[:offset] + nl + row.encode("utf-8") + raw[offset:])


def release(log):
    built = (OUT / "stage.log").read_text("utf-8")
    require(built.rstrip().endswith("RESULT: STAGE-OK") and "FETCH " + SHA in built, "stage")
    work = re.search(r"^WORK (C:\\yj-deploy\\p[0-9]{10})$", built, re.M).group(1)
    require(work.startswith(BASE + "\\"), "directory")
    src, jar = work + "\\_src\\YINJIA-" + SHA, work + "\\app-new.jar"
    s = server()
    log("CHECK")
    four = snapshot(s, log)
    sql_hashes(s, src)
    info = jar_info(s, jar)
    require("ARTIFACT " + " ".join(info) in built, "artifact")
    pending(ROOT / "deploy" / "部署台账.md", info[1])
    log("PENDING #154")
    stamp = time.strftime("%Y%m%d-%H%M%S")
    log("START " + stamp)
    paths = backup(s, stamp, log)
    # 备份期间如有人先行发布，必须在第一条写库操作前停下。
    require(snapshot(s, log) == four, "after-backup")
    log("MIGRATIONS")
    migrate(s, src, log)
    for db, original in zip(DBS, four):
        log("VERIFY " + db)
        actual = inspect_db(s, db, log)
        require(original == "FOUR " + db + " " + actual, "fourdoc-drift")
        log(f"FOUR-UNCHANGED {db} {actual}")
    require(s.ps(rf"(Get-FileHash '{APP}' -Algorithm SHA256).Hash", check=True)[1] == OLD, "concurrent")
    log("SWAP " + time.strftime("%Y%m%d-%H%M%S"))
    cfg = {**s.cfg, "server": {**s.cfg["server"], "host": "127.0.0.1"}}
    with contextlib.redirect_stdout(io.StringIO()):
        rollback = deploy_src.swap_and_restart(s, cfg, jar, True)
    log("LOGIN-OK " + time.strftime("%Y%m%d-%H%M%S"))
    require(re.fullmatch(r"C:\\yinjia\\backup\\app-\d{8}-\d{6}\.jar", rollback), "rollback-name")
    log("ROLLBACK " + rollback)
    hashes = s.ps(rf"""$ErrorActionPreference='Stop'
        (Get-FileHash '{rollback}' -Algorithm SHA256).Hash
        (Get-FileHash '{APP}' -Algorithm SHA256).Hash
        (Get-Item '{paths[0]}').Length
        (Get-Item '{paths[1]}').Length""", check=True)[1].splitlines()
    log("FILES " + " ".join(hashes))
    require(hashes[:2] == [OLD, info[1]] and len(hashes) == 4, "rollback")
    after = []
    check(s, after.append)
    for line in after:
        log(line)
    require(info[0] in "\n".join(after) and info[1] in "\n".join(after), "live-version")
    smoke(s, log)
    log("RESULT: ALL-OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ref", choices=[SHA], required=True)
    parser.add_argument("--go", action="store_true", required=True)
    parser.add_argument("--build-first", action="store_true")
    args = parser.parse_args()
    require(not (OUT / "go.log").exists(), "already-started")
    if args.build_first:
        stage()
    with (OUT / "go.log").open("x", encoding="utf-8") as fp:
        def write(msg):
            print(msg, file=fp, flush=True)
        try:
            release(write)
        except Exception as exc:
            reason = str(exc) if re.fullmatch(r"[a-z0-9-]+", str(exc)) else type(exc).__name__
            write("RESULT: FAIL-" + reason)
            raise SystemExit(1)
