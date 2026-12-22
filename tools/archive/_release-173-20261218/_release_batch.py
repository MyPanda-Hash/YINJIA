"""分批送料增量。复用 WinRM 分步构建、备份和切换，禁止迁移。"""
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/archive/_mix-mobile-time-20261218'))
import _release_net as flow
from _release_net import prev, go, server, require, check, query, DBS, FOUR, jar_info

OLD = 'EE483C8FCAAAF4C40D9E841BAAD9DACB9FD7FA8F5DF3AEC95E93636647F89E99'
ENTRY = 'assets/index-BzEgZdS5.js'
BASE = '47f87818923d0d6630edad903000924f871c20fd'
OUT = ROOT / '_scratch/batch-release-173'


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args], encoding='utf8').strip()


def inspect(s, log, sha=OLD, entry=ENTRY):
    rows = []
    check(s, rows.append)
    for row in rows:
        if row.startswith(('jar ', 'built ', 'chunk ', 'ledger ', '2026-', '1|')):
            log(row.splitlines()[0])
    data = '\n'.join(rows)
    require(sha in data and entry in data and 'Running' in data, 'app-changed')
    require((s.cfg['repo']['owner'], s.cfg['repo']['name']) == ('MyPanda-Hash', 'YINJIA'), 'repo')
    for db in DBS:
        current = query(s, db, FOUR)
        log(db + ' FOUR ' + current)
        require(data.count('1|993|179|') == 2, 'schema')
        if phase != 'check':
            prior = (OUT / 'check.log').read_text('utf8')
            require('RESULT: CHECK-OK' in prior and db + ' FOUR ' + current + '\n' in prior, 'four')
    log('RESULT: CHECK-OK')


def source(s, work, log):
    src = work + r'\_src\YINJIA-' + SHA
    names = git('diff', '--name-only', BASE, SHA, '--', 'frontend/src', 'backend/src/main/java').splitlines()
    require(len(names) == 15 and 'frontend/src/core/views/BatchSendDialog.vue' in names
            and all(re.fullmatch('frontend/src/[a-zA-Z0-9_./-]+', n) for n in names), 'files')
    require(not git('diff', '--name-only', BASE, SHA, '--', 'tools/*.sql', 'tools/db-migrations.txt'), 'sql')
    names += ['frontend/src/core/views/PanelxList.vue', 'frontend/src/core/selection/batchStatus.js',
              'backend/src/main/java/com/yinjia/mes/service/BatchService.java']
    targets = ','.join("'" + name + "'" for name in names)
    remote = s.ps(rf"""$ErrorActionPreference='Stop'
        foreach($p in @({targets})){{(Get-FileHash -LiteralPath (Join-Path '{src}' $p)).Hash}}""",
        check=True)[1].lower().splitlines()
    require(remote == [prev.digest(n) for n in names], 'source')
    log(f'SOURCE SHA256 {len(names)}/{len(names)}')
    return src


def verify(log):
    s = server()
    _, jar, sha = prev.artifact(s)
    inspect(s, log, sha, jar_info(s, jar)[0])
    go.smoke(s, log)
    log('RESULT: ALL-OK')


if __name__ == '__main__':
    phase, *args = sys.argv[1:]
    flow.NUMBER = 173
    prev.base.OUT = prev.OUT = flow.OUT = OUT
    prev.base.SQL = {}
    flow.stage.ROOT = OUT / 'source'
    flow.OLD = prev.OLD = go.OLD = OLD
    flow.ENTRY = prev.ENTRY = ENTRY
    flow.inspect = prev.before = inspect
    flow.source = prev.source = source
    if phase != 'check':
        SHA, = args
        require(re.fullmatch('[0-9a-f]{40}', SHA) and git('rev-parse', 'origin/main') == SHA, 'origin')
        prev.SHA = flow.SHA = SHA
    prev.run(phase, {'check': flow.preflight, 'fetch': prev.fetch, 'build': prev.build,
                     'swap': flow.swap, 'verify': verify}[phase])
