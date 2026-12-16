"""第 160 次增量执行与独立复验。GO 仅允许一次，预检不符则退出。"""
import argparse
import contextlib
import hashlib
import io
import re
import subprocess
import time
from _stage160 import (ROOT, OUT, SQL, SHA, OLD, ENTRY, DBS, FOUR, NAMES, go,
                       before, stage, check, deploy_src, jar_info, query, require,
                       run, server, sql_hashes)


def artifact():
    text = (OUT/'stage.log').read_text('utf8')
    require(text.rstrip().endswith('RESULT: STAGE-OK') and 'FETCH '+SHA in text, 'stage')
    work = re.search(r'WORK (C:\\yj-deploy\\p[0-9]{10})$',text,re.M).group(1)
    entry, digest, size = re.search(r'ARTIFACT (assets/index-[\w-]+\.js) ([0-9A-F]{64}) (\d+)$',text,re.M).groups()
    return work, [entry,digest,size]


def source_check(s,src,log):
    java='backend/src/main/java/com/yinjia/mes/'
    files=['frontend/package-lock.json','frontend/src/views/mobile/MobileWoBomSheet.vue',
           'frontend/src/views/mobile/MobileOtherScan.vue','frontend/src/views/modules/plan/WoBomPreview.vue',
           'frontend/src/views/modules/plan/procFlowCardPhotos.vue','frontend/src/views/modules/plan/WoBomSheet.vue',
           'frontend/src/core/views/DocSheet.vue','frontend/src/core/views/PanelxList.vue',
           java+'controller/WoBomSheetController.java',java+'controller/SelfmadePhotoController.java',
           java+'service/AttachmentService.java',java+'service/ButtonService.java',
           java+'service/MobilePatrolSaveService.java',java+'service/WorkReportReceipt.java']
    expected=[hashlib.sha256(subprocess.check_output(['git','-C',str(ROOT),'show',SHA+':'+f])).hexdigest()
              for f in files]
    paths=','.join("'"+f+"'" for f in files)
    actual=s.ps(rf"""$ErrorActionPreference='Stop'
        foreach($p in @({paths})){{(Get-FileHash -LiteralPath (Join-Path '{src}' $p)).Hash}}""",
        check=True)[1].lower().splitlines()
    require(actual==expected,'sources')
    log('SOURCE SHA256 '+str(len(files))+'/'+str(len(files)))


def db_state(s,log,db):
    rows = query(s,db,f"SELECT script_name,content_hash FROM yj_schema_log WHERE script_name IN ({NAMES})")
    require(set(rows.splitlines()) == {n+'|'+h for n,h in SQL.items()},'history')
    facts = query(s,db,"""SELECT (SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM yj_panel),
        (SELECT COUNT(*) FROM yj_field), (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.wo_report_request')
         AND name IN ('username','request_id','doc_no','payload_hash','asp_user1','asp_user2','asp_time1','asp_time2','asp_cancel')),
        (SELECT COUNT(*) FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.wo_report_request') AND is_primary_key=1),
        (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_line_patrol_head') AND name IN ('mobile_request_id','mobile_payload_hash')),
        (SELECT COUNT(*) FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.qc_line_patrol_head')
          AND name='uq_qc_line_patrol_head_mobile_request' AND is_unique=1 AND has_filter=1 AND is_disabled=0),
        (SELECT COUNT(*) FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.wo_report_request') AND name='MS_Description'),
        COL_LENGTH('dbo.yj_form_approval','self_audit')""")
    log('DB '+db+' HASHES 2/2 '+facts)
    require(facts=='983|178|'+('5910' if db==DBS[0] else '5865')+'|9|1|2|1|10|1','schema-after')
    four=query(s,db,FOUR)
    log('FOUR '+db+' '+four)
    require(four==('342|1382313720' if db==DBS[0] else '342|1379561208'),'fourdoc-after')


def verify(s,log,info):
    lines=[]
    check(s,lines.append)
    for row in lines:
        if row.startswith(('jar ','built ','chunk ','ledger ','2026-')):
            log(row.splitlines()[0])
    data='\n'.join(lines)
    require(info[1] in data and info[0] in data and 'Running' in data,'live-version')
    for db in DBS:
        db_state(s,log,db)
    go.smoke(s,log,workshop=True)
    log('RESULT: ALL-OK')


def release(log):
    work, info = artifact()
    src,jar=work+'\\_src\\YINJIA-'+SHA,work+'\\app-new.jar'
    ledger=(ROOT/'deploy/部署台账.md').read_text('utf-8-sig')
    require(any(r.startswith('| 160 |') and '待执行' in r and SHA[:10] in r and info[1][:8] in r
                for r in ledger.splitlines()),'pending')
    s=server()
    four=before(s,log)
    require(four==['342|1382313720','342|1379561208'],'fourdoc-before')
    require(jar_info(s,jar)==info and info[0]!=ENTRY,'artifact')
    source_check(s,src,log)
    sql_hashes(s,src)
    stamp=time.strftime('%Y%m%d-%H%M%S')
    log('BACKUP '+stamp)
    go.backup(s,stamp,log)
    require(before(s,log)==four,'changed-during-backup')
    log('MIGRATIONS')
    go.migrate(s,src,log)
    for db in DBS:
        db_state(s,log,db)
    require(s.ps(rf"(Get-FileHash '{go.APP}').Hash",check=True)[1]==OLD,'concurrent')
    require(jar_info(s,jar)==info,'artifact-changed')
    log('SWAP')
    cfg={**s.cfg,'server':{**s.cfg['server'],'host':'127.0.0.1'}}
    with contextlib.redirect_stdout(io.StringIO()):
        rollback=deploy_src.swap_and_restart(s,cfg,jar,True)
    log('LOGIN-OK')
    require(re.fullmatch(r'C:\\yinjia\\backup\\app-\d{8}-\d{6}\.jar',rollback),'rollback-name')
    log('ROLLBACK '+rollback)
    require(s.ps(rf"(Get-FileHash '{rollback}').Hash",check=True)[1]==OLD,'rollback')
    verify(s,log,info)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--ref',required=True,choices=[SHA])
    parser.add_argument('mode',choices=['go','verify'])
    args=parser.parse_args()
    if args.mode=='go':
        run('go',release)
    else:
        run('verify',lambda log: verify(server(),log,artifact()[1]))
