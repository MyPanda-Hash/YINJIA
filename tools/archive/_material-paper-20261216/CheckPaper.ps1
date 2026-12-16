$ErrorActionPreference = 'Stop'
foreach ($file in 'deploy/print-agent/print-agent.ps1','tools/printing/print-agent.ps1') {
    $tokens = $null
    $issues = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path $file).Path, [ref]$tokens, [ref]$issues)
    if ($issues.Count) { throw $issues[0] }
    $defs = $ast.FindAll({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -in 'Select-SemiPaper','Assert-SemiPaper'}, $true)
    if ($defs.Count -ne 2) { throw 'missing paper checks' }
    foreach ($def in $defs) { . ([scriptblock]::Create($def.Extent.Text)) }
    $sizes = @([pscustomobject]@{Width=295; Height=394}, [pscustomobject]@{Width=394; Height=295}, [pscustomobject]@{Width=827; Height=1169})
    foreach ($mm in 75,100) {
        $w = $mm*100/25.4
        $h = (175-$mm)*100/25.4
        $size = Select-SemiPaper $sizes $w $h
        if (!$size) { throw 'No paper match' }
        $settings = [pscustomobject]@{PaperSize=$size; Landscape=$false}
        Assert-SemiPaper $settings $w $h
        $blocked = $false
        try { Assert-SemiPaper $settings $h $w } catch { $blocked = $true }
        if (!$blocked) { throw 'accepted wrong orientation' }
    }
    Write-Output "$file PASS"
}
