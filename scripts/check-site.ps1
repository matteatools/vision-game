param(
    [switch]$Prepare,
    [switch]$SkipBrowser,
    [string]$OutputDirectory,
    [string]$Games,
    [string]$Modes
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot

function Invoke-Checked([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Check failed: $Command $($Arguments -join ' ')" }
}

function Find-BundledDependency([string]$RelativePath) {
    $settingsPath = Join-Path (Split-Path -Parent $Root) 'vision-game-work\tools\check-environment.json'
    if (Test-Path -LiteralPath $settingsPath) {
        $settings = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $configured = if ($RelativePath -eq 'python\python.exe') { $settings.pythonExecutable } else { $settings.playwrightModule }
        if ($configured -and (Test-Path -LiteralPath $configured)) { return [string]$configured }
    }
    if (-not $env:ProgramFiles) { return $null }
    $pattern = Join-Path $env:ProgramFiles "WindowsApps\OpenAI.CodexPrimaryRuntime.*\dependencies\$RelativePath"
    $candidate = Get-Item -Path $pattern -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if ($candidate) { return $candidate.FullName }
    return $null
}

Push-Location $Root
try {
    if ($Prepare) {
        $python = Find-BundledDependency 'python\python.exe'
        if (-not $python) { $python = (Get-Command python -ErrorAction Stop).Source }
        Invoke-Checked $python @('scripts/build-home-thumbnails.py')
        Invoke-Checked $python @('scripts/build-anzan-previews.py')
        & (Join-Path $PSScriptRoot 'build-site.ps1')
        Invoke-Checked $python @('scripts/sync-game-support.py')
    }
    & (Join-Path $PSScriptRoot 'check-seo.ps1')
    Invoke-Checked 'node' @('scripts/check-runtime.cjs')
    Invoke-Checked 'node' @('--test', 'scripts/tests/game-storage.test.cjs', 'scripts/tests/game-lifecycle.test.cjs', 'scripts/tests/game-online.test.cjs', 'games/world-zoo/game-core.test.js')
    if (-not $SkipBrowser) {
        if (-not $env:PLAYWRIGHT_MODULE) {
            $bundled = Find-BundledDependency 'node\node_modules\playwright'
            if ($bundled) { $env:PLAYWRIGHT_MODULE = $bundled }
        }
        $browserModes = @(($Modes -split ',') | Where-Object { $_ -and $_ -notin @('online','tablet','catalog') })
        if (-not $Modes -or $browserModes.Count -gt 0) {
            Write-Host 'Game startup, storage, layout, and interruption checks'
            $arguments = @('scripts/check-games.cjs')
            if ($OutputDirectory) { $arguments += "--output=$OutputDirectory" }
            if ($Games) { $arguments += "--games=$Games" }
            if ($Modes) { $arguments += "--modes=$($browserModes -join ',')" }
            Invoke-Checked 'node' $arguments
        }
        if ((-not $Modes -and -not $Games) -or 'catalog' -in ($Modes -split ',')) {
            Write-Host 'Home overview, search, and return navigation checks'
            $arguments = @('scripts/check-catalog.cjs')
            if ($OutputDirectory) { $arguments += "--output=$(Join-Path $OutputDirectory 'catalog')" }
            Invoke-Checked 'node' $arguments
        }
        if (-not $Modes -or 'online' -in ($Modes -split ',')) {
            Write-Host 'Online disconnection and recovery checks (simulated transport)'
            $arguments = @('scripts/check-online.cjs')
            if ($OutputDirectory) { $arguments += "--output=$(Join-Path $OutputDirectory 'online')" }
            if ($Games) { $arguments += "--games=$Games" }
            Invoke-Checked 'node' $arguments
        }
        if (-not $Modes -or 'tablet' -in ($Modes -split ',')) {
            Write-Host 'Tablet selection and story navigation checks'
            $arguments = @('scripts/check-tablet.cjs')
            if ($OutputDirectory) { $arguments += "--output=$(Join-Path $OutputDirectory 'tablet')" }
            if ($Games) { $arguments += "--games=$Games" }
            Invoke-Checked 'node' $arguments
        }
    } else {
        Write-Host 'Browser checks skipped by request; this is not a full site check.'
    }
    Write-Host 'Site checks completed. Nothing was published.'
} finally {
    Pop-Location
}
