"""#177 只读核对部署文件状态与 8090 服务归属。只记时间、大小及进程标识。"""
from _release_mobile import OUT, last, server, require, git, SHA
import re
import time

if __name__ == "__main__":
    require(git("rev-parse","HEAD")==SHA, "ref")
    work = re.search(r"WORK (C:\\yj-deploy\\p\d{10})$", (OUT/"fetch.log").read_text("utf8"), re.M)[1]
    with (OUT/time.strftime("inspect-%H%M%S.log")).open("x", encoding="utf8") as fp:
        def log(line):
            print(line, file=fp, flush=True)
        last.runtime(log)
        s = server()
        log(s.ps(rf"""$ErrorActionPreference='Stop'
        Get-Date -Format s
        foreach($p in '_src.zip','app-new.jar','build.log') {{
          $f=Join-Path '{work}' $p
          if(Test-Path -LiteralPath $f){{
             $item=Get-Item -LiteralPath $f
             "FILE $p $($item.Length) $($item.LastWriteTime.ToString('s'))"
          }}
        }}
        foreach($p in 'frontend\package.json','backend\pom.xml','tools\db-migrations.txt','frontend\dist\index.html') {{
           "$p $(Test-Path -LiteralPath (Join-Path '{work}\_src\YINJIA-{SHA}' $p))"
        }}
        $svc=New-Object -ComObject Schedule.Service
        $svc.Connect()
        foreach($t in $svc.GetRunningTasks(0)) {{
          if($t.Name -eq 'YINJIA-MES') {{ "TASK pid=$($t.EnginePID)" }}
        }}
        Get-CimInstance Win32_Process -Filter "Name='cmd.exe' OR Name='java.exe'" |
          Where-Object {{ $_.CommandLine -match 'start-service\.bat|-jar\s+"?(\.[\\/])?app\.jar' }} |
          ForEach-Object {{ "PROCESS $($_.Name) pid=$($_.ProcessId) parent=$($_.ParentProcessId) born=$($_.CreationDate.ToString('s'))" }}
        """,check=True)[1])
