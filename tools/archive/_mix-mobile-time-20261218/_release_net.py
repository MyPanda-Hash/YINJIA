"""净需求及手机投料容差。只换应用，沿用既有 WinRM 检查、双库备份及验收。"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/archive/_release-169-20261218'))
import _release as prev
from _release import DBS, FOUR, FOUR_SUMS, go, stage, server, check, query, require, jar_info, deploy_src
import contextlib
import io
import re
import time
import subprocess

OLD = 'D1BF045287FA43FFA1BAAD05199F5F8228D3977BC50C26B3E25B74D148A03AF2'
ENTRY = 'assets/index-Bb4x1VtI.js'
OUT = ROOT / '_scratch/net-hidden-1218'
NUMBER = 170
VERSION = '1.0.55'
BASELINE = '27bea423a'
if sys.argv[1:2] == ['--manual-end']:
    sys.argv.pop(1)
    NUMBER = 171
    VERSION = '1.0.56'
    BASELINE = '93011c2b399b34f1b17d7cce1ae7abffc149b730'
    OLD = 'CBF9DF4D96A5B83CB94EBDB65305CC3C351F6BB243F009C79A718D8071287DC0'
    ENTRY = 'assets/index-sWPXhUqh.js'
    OUT = ROOT / '_scratch/mix-end-release-1218'
elif sys.argv[1:2] == ['--forming']:
    sys.argv.pop(1)
    NUMBER = 172
    VERSION = '1.0.56'
    BASELINE = '9a391a77ad17b12693aa430603bd008b68207893'
    OLD = 'C4F869EC87ED5B2434CA5D0E9CA786A418EAFFEB59B2B16C5AC2AE371E339C20'
    ENTRY = 'assets/index-15k6cuDF.js'
    OUT = ROOT / '_scratch/mix-forming-release-1218'


def inspect(s, log, sha=OLD, entry=ENTRY):
    rows = []
    check(s, rows.append)
    for row in rows:
        if row.startswith(('jar ', 'built ', 'chunk ', 'ledger ', '2026-', '1|')):
            log(row.splitlines()[0])
    require(sha in '\n'.join(rows) and entry in '\n'.join(rows) and 'Running' in '\n'.join(rows), 'app-changed')
    require((s.cfg['repo']['owner'],s.cfg['repo']['name']) == ('MyPanda-Hash','YINJIA'), 'repo')
    for db, four in zip(DBS, FOUR_SUMS):
        log(db+' snapshot')
        state = query(s, db, """SELECT
            (SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM yj_panel),
            (SELECT COUNT(*) FROM dbo.wo_mixing_list WHERE 标记='N' AND ISNULL(asp_cancel,'N')<>'Y')""")
        log(db+' LOG PANELS DRAFT '+state)
        require(state.startswith('993|179|'), 'metadata')
        values = query(s, db, """SELECT DISTINCT CONVERT(varchar(100),CONVERT(varbinary(40),超额数量),2)
            FROM dbo.bs_mix_bom WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(超额数量,'')<>''""")
        for hexvalue in values.splitlines():
            value = bytes.fromhex(hexvalue).decode('utf-16le').strip()
            if not value:
                continue
            pct = re.sub('[%％]$', '', value).strip()
            require(re.fullmatch(r'(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)',pct) and 0 <= float(pct) <= 100, 'config')
        log(db+' TOLERANCES-OK')
        current = query(s,db,FOUR)
        log(db+' FOUR '+current)
        require(current==four, 'four')
    log('RESULT: CHECK-OK')


def preflight(log):
    inspect(server(),log)


def source(s, work, log):
    src = work+r"\_src\YINJIA-"+SHA
    # 使用 Git 的对象字节，避免比较开发机的 CRLF。
    names = subprocess.check_output(["git","-C",str(ROOT),"diff","--name-only",BASELINE,SHA,"--",
                                    "backend/src/main/java","frontend/src",f"android/releases/{VERSION}.json"],text=True).splitlines()
    require(names and all(re.fullmatch(r'[a-zA-Z0-9_./-]+',n) for n in names), 'file-list')
    if NUMBER == 171:
        expected = ['frontend/src/views/mobile/'+f for f in
                    ('MixTimeField.vue', 'MobileMixDoc.vue', 'mixTime.js', 'mixTime.test.js')]
        expected += ['frontend/src/i18n/locales/en.js', 'frontend/src/i18n/locales/ja.js', f'android/releases/{VERSION}.json']
        require(sorted(names) == sorted(expected), 'unexpected-files')
    elif NUMBER == 172:
        require(SHA == 'e1d3b53b7e40588f30f3ffe0f4cb0589f77c01dc' and len(names) == 31 and
                any(n.endswith('/FormingPlan.java') for n in names), 'forming-ref')
    else:
        require(any(n.endswith('MixTolerance.java') for n in names),'no-tolerance')
    lines = []
    for start in range(0, len(names), 12):
        targets = ','.join("'"+n+"'" for n in names[start:start+12])
        lines.extend(s.ps(rf"""$ErrorActionPreference='Stop'
            foreach($p in @({targets})){{(Get-FileHash -LiteralPath (Join-Path '{src}' $p)).Hash}}""",
            check=True)[1].lower().splitlines())
    require(lines == [prev.digest(p) for p in names], 'source')
    log(f'SOURCE SHA256 {len(names)}/{len(names)}')
    return src


def swap(log):
    s = server()
    work, jar, sha = prev.artifact(s)
    pending = (ROOT/'deploy/部署台账.md').read_text('utf-8-sig')
    require(any(r.startswith(f'| {NUMBER} |') and '待执行' in r and SHA[:10] in r and sha[:8] in r
                for r in pending.splitlines()), 'pending')
    inspect(s,log)
    source(s,work,log)
    go.backup(s, time.strftime('%Y%m%d-%H%M%S'),log)
    require(s.ps(rf"(Get-FileHash -LiteralPath '{go.APP}').Hash",check=True)[1]==OLD,'concurrent')
    log('SWAP')
    cfg = dict(s.cfg, server=dict(s.cfg['server'],host='127.0.0.1'))
    with contextlib.redirect_stdout(io.StringIO()):
        rollback = deploy_src.swap_and_restart(s,cfg,jar,True)
    require(re.fullmatch(r'C:\\yinjia\\backup\\app-\d{8}-\d{6}\.jar',rollback),'rollback-path')
    log('LOGIN-OK ROLLBACK '+rollback)
    require(s.ps(rf"(Get-FileHash -LiteralPath '{rollback}').Hash",check=True)[1]==OLD,'rollback')
    log('RESULT: SWAP-OK')


def verify(log):
    s = server()
    _, jar, sha = prev.artifact(s)
    inspect(s,log,sha,jar_info(s,jar)[0])
    go.smoke(s,log,workshop=True)
    if NUMBER in (171, 172):
        log('RESULT: ALL-OK')
        return
    from _check_pot import main
    main()
    facts = (OUT/'after.log').read_text('utf8')
    require(facts.count('HP_G=511983.7')==2 and facts.count('RATIO=12.05% PCT=3')==2, 'mix-order')
    for fact in facts.splitlines():
        if fact.startswith('ROWS='):
            log(fact)
    log('RESULT: ALL-OK')


if __name__ == '__main__':
    prev.base.OUT = prev.OUT = OUT
    prev.base.SQL = {}
    stage.ROOT = OUT / 'source'
    if sys.argv[1:] == ['check']:
        prev.run('inspect',preflight)
    else:
        phase, SHA = sys.argv[1:]
        require(re.fullmatch('[0-9a-f]{40}', SHA), 'sha')
        require(subprocess.check_output(['git','-C',str(ROOT),'rev-parse','origin/main'],text=True).strip()==SHA,'origin')
        prev.OLD = go.OLD = OLD
        prev.ENTRY = ENTRY
        prev.SHA = SHA
        prev.before = inspect
        prev.source = source
        prev.run(phase, {'fetch':prev.fetch,'build':prev.build,'swap':swap,'verify':verify}[phase])
