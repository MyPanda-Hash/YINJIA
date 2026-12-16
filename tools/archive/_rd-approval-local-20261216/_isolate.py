"""Run the existing RD_APPROVAL SQL checks in a fresh local-only Docker container per test."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time
import zipfile

root = Path.cwd()
archive = root / 'tools' / 'archive'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('mode', choices=['allocation', 'jdbc'])
parser.add_argument('--jar', type=Path)
args = parser.parse_args()
docker = ['docker', '--context', 'default']
image = 'mcr.microsoft.com/mssql/server:2019-latest'
jdbc = args.mode == 'jdbc'
if jdbc:
    if not args.jar or not args.jar.is_file():
        parser.error('jdbc requires --jar <local Spring Boot package>')
    java = Path(os.environ['JAVA_HOME']) / 'bin' / ('java.exe' if os.name == 'nt' else 'java')
    version = subprocess.check_output([java, '-version'], stderr=subprocess.STDOUT, text=True)
    if not re.search(r'version "25[."]', version):
        parser.error('JAVA_HOME must point to JDK 25')
    print(version.splitlines()[0])
    print('jar SHA256', hashlib.sha256(args.jar.read_bytes()).hexdigest())
    check = archive / '_approval-lock-20261216' / 'ApprovalLockCheck.java'
else:
    check = archive / '_review-20261216' / '_allocation.py'
if not check.is_file():
    parser.error('run from the repository root')

name = 'yinjia-workshop-verify-' + secrets.token_hex(12)
env = dict(os.environ, MSSQL_SA_PASSWORD='Qr9!' + secrets.token_hex(24), WORKSHOP_TEST_CONTAINER=name)
network = ['--publish', '127.0.0.1::1433'] if jdbc else ['--network', 'none']
container = subprocess.check_output(docker + [
    'create', '--pull=never', '--name', name, '--label', 'yinjia.test=workshop', *network,
    '--env', 'MSSQL_PID=Developer', '--env', 'ACCEPT_EULA=Y', '--env', 'MSSQL_SA_PASSWORD', image
], env=env, text=True).strip()
if not re.fullmatch('[0-9a-f]{64}', container):
    raise RuntimeError('Docker did not return a container ID')
print('Created', name, container[:12], flush=True)
try:
    subprocess.check_call(docker + ['start', container], stdout=subprocess.DEVNULL)
    details = json.loads(subprocess.check_output(docker + ['inspect', container]))[0]
    if details['Mounts'] or details['Id'] != container or details['Name'] != '/' + name:
        raise RuntimeError('unexpected container identity or mount')
    ports = details['NetworkSettings']['Ports']
    if jdbc:
        if not ports.get('1433/tcp') or len(ports['1433/tcp']) != 1 or ports['1433/tcp'][0]['HostIp'] != '127.0.0.1':
            raise RuntimeError('JDBC test requires a single loopback mapping')
        port = ports['1433/tcp'][0]['HostPort']
        print('JDBC on 127.0.0.1 port', port, 'without mounts')
    elif details['HostConfig']['NetworkMode'] != 'none' or ports:
        raise RuntimeError('allocation test requires no network')
    else:
        print('SQL concurrency test without network or mounts')
    ready = ('export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"; c=/opt/mssql-tools18/bin/sqlcmd; '
             '[ -x "$c" ] || c=/opt/mssql-tools/bin/sqlcmd; '
             'exec "$c" -C -S tcp:127.0.0.1,1433 -U sa -d tempdb -b -l 2 -Q "SELECT 1"')
    deadline = time.monotonic() + 90
    while subprocess.call(docker + ['exec', container, 'sh', '-c', ready],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL):
        if time.monotonic() > deadline:
            raise RuntimeError('temporary SQL Server did not become ready')
        time.sleep(1)
    sys.stdout.flush()
    if jdbc:
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as out:
            with zipfile.ZipFile(args.jar) as package:
                for path in package.namelist():
                    if path.startswith(('BOOT-INF/classes/', 'BOOT-INF/lib/')) and path.endswith(('.class', '.jar')):
                        package.extract(path, out)
            boot = Path(out) / 'BOOT-INF'
            cp = os.pathsep.join(map(str, [boot / 'classes', boot / 'lib' / '*']))
            subprocess.run([java, '-Dstdout.encoding=UTF-8', '-cp', cp, check, port], check=True, env=env, timeout=150)
    else:
        subprocess.run([sys.executable, check], check=True, env=env, timeout=150)
finally:
    subprocess.check_call(docker + ['rm', '--force', container], stdout=subprocess.DEVNULL)
    if subprocess.check_output(docker + ['ps', '-aq', '--filter', 'id=' + container]).strip():
        raise RuntimeError('test container still present')
    print('Removed and verified absent', container[:12])
