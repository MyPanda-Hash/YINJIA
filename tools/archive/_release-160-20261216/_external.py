"""只读外网检查。用已推送源码执行 npm ci 和 npm run build 后，传入 dist 路径。"""
import hashlib
import re
import sys
from pathlib import Path
import requests

base = 'http://36.140.66.163:8090/'
dist = Path(sys.argv[1])
entry = 'assets/index-DJA-o6-o.js'
names = [entry]
for label in ('MobileMoldQuality','MobileOtherScan','MobileReport','MobileSelfmadePhoto',
              'MobileWoBomSheet','PanelxList','ScheduleBoard','scheduledBom','WoBomSheet'):
    file, = (dist/'assets').glob(label+'-*.js')
    names.append('assets/'+file.name)

def read(path):
    response=requests.get(base+path,timeout=20,allow_redirects=False)
    response.raise_for_status()
    if response.status_code != 200:
        raise RuntimeError(path)
    return response

html=read('').text
if re.search(r'assets/index-[\w-]+\.js',html).group()!=entry:
    raise RuntimeError('wrong entry')
print('ENTRY',entry)
for name in names:
    data=read(name).content
    if data!=(dist/name).read_bytes():
        raise RuntimeError('asset mismatch: '+name)
    print(name,len(data),hashlib.sha256(data).hexdigest()[:16])
codes={item['code'] for item in read('api/base/factory/list').json()['data']}
if 'YJ' not in codes:
    raise RuntimeError('factory')
print('FACTORY YJ OK, YJ_TEST public:', 'YJ_TEST' in codes)
print('RESULT: EXTERNAL-OK')
