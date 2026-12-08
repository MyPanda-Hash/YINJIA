$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
. (Join-Path $root 'deploy\print-agent\compat-ps2.ps1') -Force
$json = '{"user":"admin","port":18777,"useSystemProxy":true}'
$o = ConvertFrom-JsonCompat $json
"PSObject.Properties.Name = " + ($o.PSObject.Properties.Name -join ',')
"有 useSystemProxy? " + ($o.PSObject.Properties.Name -contains 'useSystemProxy')
$v = $false
if ($o.PSObject.Properties.Name -contains 'useSystemProxy') { $v = [bool]$o.useSystemProxy }
"解析出来的值 = $v (应为 True)"
$json2 = '{"user":"admin"}'
$o2 = ConvertFrom-JsonCompat $json2
$v2 = $false
if ($o2.PSObject.Properties.Name -contains 'useSystemProxy') { $v2 = [bool]$o2.useSystemProxy }
"缺键时不报错,值 = $v2 (应为 False)"