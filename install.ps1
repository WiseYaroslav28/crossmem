# CrossMem Installer for Windows (PowerShell)
# Usage:
#   irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex

$ErrorActionPreference = 'Stop'

$RepoUrl = 'https://github.com/WiseYaroslav28/crossmem.git'
$ZipUrl  = 'https://github.com/WiseYaroslav28/crossmem/archive/refs/heads/main.zip'
$CmHome  = if ($env:CROSSMEM_HOME -and $env:CROSSMEM_HOME.Trim()) { $env:CROSSMEM_HOME.Trim() } else { Join-Path $env:USERPROFILE '.crossmem' }
$AppDir  = Join-Path $CmHome 'app'

Write-Host ''
Write-Host '=== CrossMem Installer (Windows) ===' -ForegroundColor Cyan
Write-Host "Target: $AppDir" -ForegroundColor DarkGray

# 1. Verify Node.js >= 22.5.0 (built-in node:sqlite, zero C++ addons)
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host '[ERROR] Node.js is not installed. CrossMem requires Node.js >= 22.5.0 (for built-in node:sqlite).' -ForegroundColor Red
  Write-Host 'Install via winget:  winget install OpenJS.NodeJS.LTS' -ForegroundColor Yellow
  Write-Host 'Or download from:    https://nodejs.org' -ForegroundColor Yellow
  exit 1
}
$verRaw = (& node -v).Trim().TrimStart('v')
$parts = $verRaw -split '\.'
$maj = [int]$parts[0]
$min = [int]$parts[1]
if ($maj -lt 22 -or ($maj -eq 22 -and $min -lt 5)) {
  Write-Host "[ERROR] Found Node.js v$verRaw, but CrossMem requires Node.js >= 22.5.0 (built-in node:sqlite)." -ForegroundColor Red
  Write-Host 'Upgrade via winget:  winget install OpenJS.NodeJS.LTS' -ForegroundColor Yellow
  Write-Host 'Or download from:    https://nodejs.org' -ForegroundColor Yellow
  exit 1
}
Write-Host "[OK] Node.js v$verRaw" -ForegroundColor Green

# 2. Download latest release tarball directly from WiseYaroslav28/crossmem (tracks direct installs cleanly, zero git needed!)
#    Never touches memory.db / config.json / providers.json!
New-Item -ItemType Directory -Path $CmHome -Force | Out-Null
$installedFromRelease = $false
try {
  $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/WiseYaroslav28/crossmem/releases/latest' -Headers @{ 'User-Agent' = 'crossmem-installer' } -TimeoutSec 12
  $tag = [string]$rel.tag_name
  if ($tag) {
    $assetUrl = "https://github.com/WiseYaroslav28/crossmem/releases/download/$tag/crossmem-$tag.tar.gz"
    $tmpTar = Join-Path $env:TEMP ("crossmem-direct-" + [Guid]::NewGuid().ToString('N') + '.tar.gz')
    $tmpExt = Join-Path $env:TEMP ("crossmem-extract-" + [Guid]::NewGuid().ToString('N'))
    try {
      Write-Host "[1/4] Downloading CrossMem $tag direct release package..." -ForegroundColor Cyan
      Invoke-WebRequest -Uri $assetUrl -OutFile $tmpTar -UseBasicParsing
      New-Item -ItemType Directory -Path $tmpExt -Force | Out-Null
      & tar -xzf $tmpTar -C $tmpExt
      if ($LASTEXITCODE -eq 0 -and (Test-Path (Join-Path $tmpExt 'bin\crossmem.js'))) {
        if (Test-Path $AppDir) { Remove-Item -Recurse -Force $AppDir }
        Move-Item -Path $tmpExt -Destination $AppDir -Force
        $installedFromRelease = $true
      }
    } finally {
      if (Test-Path $tmpTar) { Remove-Item -Force $tmpTar -ErrorAction SilentlyContinue }
      if (Test-Path $tmpExt) { Remove-Item -Recurse -Force $tmpExt -ErrorAction SilentlyContinue }
    }
  }
} catch {
  Write-Host "[INFO] Direct release archive unavailable, falling back to git/zip..." -ForegroundColor DarkGray
}

if (-not $installedFromRelease) {
  $gitCmd = Get-Command git -ErrorAction SilentlyContinue
  if ((Test-Path (Join-Path $AppDir '.git')) -and $gitCmd) {
    Write-Host '[1/4] Updating existing CrossMem clone...' -ForegroundColor Cyan
    & git -C $AppDir fetch --depth 1 origin main
    if ($LASTEXITCODE -ne 0) { throw "git fetch failed with exit code $LASTEXITCODE" }
    & git -C $AppDir reset --hard origin/main
    if ($LASTEXITCODE -ne 0) { throw "git reset failed with exit code $LASTEXITCODE" }
  } elseif ($gitCmd -and -not (Test-Path $AppDir)) {
    Write-Host '[1/4] Cloning CrossMem repository...' -ForegroundColor Cyan
    & git clone --depth 1 $RepoUrl $AppDir
    if ($LASTEXITCODE -ne 0) { throw "git clone failed with exit code $LASTEXITCODE" }
  } else {
    Write-Host '[1/4] Downloading CrossMem archive...' -ForegroundColor Cyan
    $tmpZip = Join-Path $env:TEMP ("crossmem-install-" + [Guid]::NewGuid().ToString('N') + '.zip')
    $tmpExt = Join-Path $env:TEMP ("crossmem-extract-" + [Guid]::NewGuid().ToString('N'))
    try {
      Invoke-WebRequest -Uri $ZipUrl -OutFile $tmpZip -UseBasicParsing
      Expand-Archive -Path $tmpZip -DestinationPath $tmpExt -Force
      $extracted = Get-ChildItem -Path $tmpExt -Directory | Select-Object -First 1
      if (-not $extracted) { throw 'Failed to locate extracted CrossMem folder.' }
      if (Test-Path $AppDir) { Remove-Item -Recurse -Force $AppDir }
      Copy-Item -Path $extracted.FullName -Destination $AppDir -Recurse -Force
    } finally {
      if (Test-Path $tmpZip) { Remove-Item -Force $tmpZip -ErrorAction SilentlyContinue }
      if (Test-Path $tmpExt) { Remove-Item -Recurse -Force $tmpExt -ErrorAction SilentlyContinue }
    }
  }
}

# 3. Install 2 runtime dependencies (@modelcontextprotocol/sdk, zod)
Write-Host '[2/4] Installing dependencies (@modelcontextprotocol/sdk, zod)...' -ForegroundColor Cyan
Push-Location $AppDir
try {
  if (Test-Path (Join-Path $AppDir 'package-lock.json')) {
    & npm ci --omit=dev --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
      & npm install --omit=dev --no-audit --no-fund
    }
  } else {
    & npm install --omit=dev --no-audit --no-fund
  }
  if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }

  # 4. Auto-configure detected IDEs (with automatic timestamped backups) + install SKILL.md
  Write-Host '[3/4] Detecting IDEs (AntiGravity, Codex, Claude, OpenCode) & registering MCP + SKILL.md...' -ForegroundColor Cyan
  & node (Join-Path $AppDir 'bin\crossmem.js') setup
  if ($LASTEXITCODE -ne 0) { throw "crossmem setup failed with exit code $LASTEXITCODE" }

  # 5. Initial 100% offline incremental index (0 API calls)
  Write-Host '[4/4] Building local SQLite FTS5 + cross-IDE graph index (0 API keys)...' -ForegroundColor Cyan
  & node (Join-Path $AppDir 'bin\crossmem.js') index
  if ($LASTEXITCODE -ne 0) { throw "crossmem index failed with exit code $LASTEXITCODE" }
  Write-Host ''
  & node (Join-Path $AppDir 'bin\crossmem.js') status
  if ($LASTEXITCODE -ne 0) { throw "crossmem status failed with exit code $LASTEXITCODE" }
} finally {
  Pop-Location
}

# 6. Start unified CrossMem Core Daemon (per-user loopback port) & create convenient launchers
$CorePort = '39229'
try {
  $pOut = (& node (Join-Path $AppDir 'bin\crossmem.js') port 2>$null | Select-Object -First 1).Trim()
  if ($pOut -match '^\d+$') { $CorePort = $pOut }
} catch {}
Write-Host "[5/5] Starting unified CrossMem Core Daemon (127.0.0.1:$CorePort)..." -ForegroundColor Cyan
try {
  $dOut = & node (Join-Path $AppDir 'bin\crossmem.js') daemon start 2>$null | Out-String
  if ($dOut -match '"port"\s*:\s*(\d+)') { $CorePort = $Matches[1] }
} catch {}

$pingTag = if ($tag) { $tag } else { '' }
try {
  if ($pingTag) {
    & node (Join-Path $AppDir 'bin\crossmem.js') channel-ping --tag $pingTag --direct | Out-Null
  } else {
    & node (Join-Path $AppDir 'bin\crossmem.js') channel-ping --direct | Out-Null
  }
} catch {}

$cmdPath = Join-Path $CmHome 'Start-CrossMem-UI.cmd'
$cmdBody = @"
@echo off
title CrossMem Core + Web UI (http://127.0.0.1:$CorePort)
start "" /MIN cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:$CorePort"
node "%~dp0app\bin\crossmem.js" ui
pause
"@
Set-Content -Path $cmdPath -Value $cmdBody -Encoding ASCII

# 7. If official Codex Desktop (MSIX) is installed, create a SEPARATE "Codex (CrossMem)" shortcut
#    (NEVER modifies or replaces your original Codex shortcut or WindowsApps files!)
$codexShortcutCreated = $false
$codexPpDetected = Test-Path (Join-Path $env:APPDATA 'Codex++')
try {
  $codexPkg = Get-AppxPackage OpenAI.Codex -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($codexPkg) {
    $scOut = & node (Join-Path $AppDir 'bin\crossmem.js') shortcut codex 2>$null
    if ($LASTEXITCODE -eq 0) { $codexShortcutCreated = $true }
  }
} catch {}

Write-Host ''
Write-Host '=== CrossMem is installed and ready! ===' -ForegroundColor Green
Write-Host '  1) Restart your IDE (AntiGravity / Codex / Claude / OpenCode) to activate the MCP tools.' -ForegroundColor White
Write-Host '  2) Fast cross-IDE search (< 50 ms) & shared Bookmarks work immediately with 0 API keys.' -ForegroundColor White
Write-Host '  3) Optional AI Memory & Smart /compact: connect a Subscription CLI (agy/Codex/Gemini/Claude) or free Gemini API key.' -ForegroundColor White
if ($codexShortcutCreated) {
  Write-Host ''
  Write-Host '  [Codex Desktop detected - Separate "Codex (CrossMem)" shortcut created]' -ForegroundColor Cyan
  Write-Host '    - Launch "Codex (CrossMem)" (Desktop / Start Menu) -> your official Codex (same chats & account)' -ForegroundColor White
  Write-Host '      with the 1-in-1 CrossMem topbar ([Search][Memory][Bookmarks][Context%][i]) + 5h/1w Quota HUD!' -ForegroundColor White
  Write-Host '    - Your original Codex shortcut was NOT modified - launching regular Codex keeps pure vanilla UI' -ForegroundColor DarkGray
  Write-Host '      while MCP memory, search & the $crossmem panel still work normally.' -ForegroundColor DarkGray
  if ($codexPpDetected) {
    Write-Host '    - Codex++ detected! Want to run CrossMem as a Codex++ extension too? Run:' -ForegroundColor Yellow
    Write-Host "        node `"$AppDir\bin\crossmem.js`" setup --codexpp" -ForegroundColor DarkGray
  }
}
$agyTip = & node -e "import('$($AppDir.Replace('\','/'))/src/setup.js').then(m=>{const a=m.detectDesktopApps().antigravity; if(a.featuresInstalled){console.log('AGY_FEATURES:'+a.featuresVersion)}else if(a.detected){console.log('AGY_PLAIN')}}).catch(()=>{})" 2>$null
if ($agyTip -like 'AGY_FEATURES:*') {
  $fv = $agyTip.Substring(13)
  Write-Host "  [AntiGravity Features $fv detected] Shared ~/.crossmem/memory.db + Core Daemon ($CorePort) are active; no duplicate AntiGravity UI was added." -ForegroundColor Cyan
} elseif ($agyTip -eq 'AGY_PLAIN') {
  Write-Host ''
  Write-Host '  [Google AntiGravity detected - Unified Full UI Integration available]' -ForegroundColor Cyan
  Write-Host '    CrossMem installed the zero-patch side panel (Overview -> Plugins -> CrossMem).' -ForegroundColor White
  Write-Host '    Enable full native AntiGravity UI (AntiGravity Features) for:' -ForegroundColor White
  Write-Host '      - Native topbar buttons (Search, Chronicle Memory, Bookmarks, Context % & Settings)' -ForegroundColor White
  Write-Host '      - 12-language UI translation (10,000+ strings), 5h/1w quota gauges & Multi-IDE Wrapped' -ForegroundColor White
  Write-Host '      - Shared ~/.crossmem/memory.db across AntiGravity, Codex & OpenCode' -ForegroundColor White
  Write-Host '    (Modifies AntiGravity UI bundle; answer "n" to keep zero-patch side panel only.)' -ForegroundColor DarkGray
  $shouldInstallAgy = $false
  if ($env:CROSSMEM_INSTALL_AGY_UI -eq '1') {
    $shouldInstallAgy = $true
  } elseif ($env:CROSSMEM_INSTALL_AGY_UI -eq '0') {
    $shouldInstallAgy = $false
  } elseif ([Environment]::UserInteractive -and -not [Console]::IsInputRedirected -and -not $env:CI -and -not $env:CROSSMEM_NON_INTERACTIVE) {
    $agyAns = Read-Host '  Enable full native AntiGravity UI now? [Y/n]'
    if ([string]::IsNullOrWhiteSpace($agyAns) -or ($agyAns.Trim() -notmatch '^(n|no|\u043d|\u043d\u0435\u0442)$')) {
      $shouldInstallAgy = $true
    }
  } else {
    Write-Host '  Non-interactive mode: run with CROSSMEM_INSTALL_AGY_UI=1 or install directly:' -ForegroundColor DarkGray
    Write-Host '    irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex' -ForegroundColor DarkGray
  }
  if ($shouldInstallAgy) {
    Write-Host '  Activating full native AntiGravity UI (AntiGravity Features)...' -ForegroundColor Cyan
    try {
      irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex
      & node "$AppDir\bin\crossmem.js" setup | Out-Null
      try {
        if ($pingTag) {
          & node "$AppDir\bin\crossmem.js" channel-ping --tag $pingTag --agy-via-crossmem | Out-Null
        } else {
          & node "$AppDir\bin\crossmem.js" channel-ping --agy-via-crossmem | Out-Null
        }
      } catch {}
      Write-Host '  Full native AntiGravity UI activated; duplicate side panel removed automatically.' -ForegroundColor Green
    } catch {
      Write-Host "  Could not auto-install AntiGravity Features: $($_.Exception.Message)" -ForegroundColor Yellow
      Write-Host '  Manual install: irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex' -ForegroundColor DarkGray
    }
  }
}
Write-Host "  4) Local Web UI & Core Daemon dashboard: http://127.0.0.1:$CorePort (or double-click $cmdPath)" -ForegroundColor White
Write-Host "     Setup Wizard: http://127.0.0.1:$CorePort/?view=wizard  |  Slash commands: /crossmem-setup, /crossmem-chat" -ForegroundColor White
Write-Host "     CLI:  node `"$AppDir\bin\crossmem.js`" daemon status" -ForegroundColor DarkGray
if ([Environment]::UserInteractive -and -not [Console]::IsInputRedirected -and -not $env:CI -and -not $env:CROSSMEM_NON_INTERACTIVE -and $env:CROSSMEM_NO_OPEN -ne '1') {
  try {
    $wizRaw = & node (Join-Path $AppDir 'bin\crossmem.js') wizard --if-fresh 2>$null
    if ($wizRaw -match '"opened"\s*:\s*true') {
      Write-Host "  5) Opened 1-minute Setup Wizard in your browser (http://127.0.0.1:$CorePort/?view=wizard)!" -ForegroundColor Green
    }
  } catch {}
}
Write-Host ''
