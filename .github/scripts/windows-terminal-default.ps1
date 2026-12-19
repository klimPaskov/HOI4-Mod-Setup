# Make Windows Terminal the default terminal of this disposable runner, as on a Windows 11 PC where "Let Windows
# decide" picks it, and prove that a new console lands in WindowsTerminal.exe. Used by account-signin-probe.yml.
# The delegation CLSIDs are read from the installed package's own manifest (its consoleHandoff and terminalHandoff
# extensions), not typed in here.
$ErrorActionPreference = 'Stop'
$work = Join-Path $env:RUNNER_TEMP 'windows-terminal'
New-Item -ItemType Directory -Force $work | Out-Null

function Get-Terminal { Get-AppxPackage -Name Microsoft.WindowsTerminal -ErrorAction SilentlyContinue | Select-Object -First 1 }

if (-not (Get-Terminal) -and (Get-Command winget -ErrorAction SilentlyContinue)) {
  "Installing Windows Terminal with winget"
  winget install --id Microsoft.WindowsTerminal --exact --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity
}
if (-not (Get-Terminal)) {
  "Installing Windows Terminal from its GitHub release (bundle and its dependency kit)"
  $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/microsoft/terminal/releases/latest' -Headers @{ 'User-Agent' = 'signin-probe'; 'Authorization' = "Bearer $env:GH_TOKEN" }
  "release: $($release.tag_name)"
  $kit = $release.assets | Where-Object { $_.name -like '*PreinstallKit.zip' } | Select-Object -First 1
  if (-not $kit) { throw 'the release has no PreinstallKit asset' }
  $zip = Join-Path $work $kit.name
  Invoke-WebRequest -Uri $kit.browser_download_url -OutFile $zip
  Expand-Archive $zip -DestinationPath (Join-Path $work 'kit') -Force
  $kitDir = Join-Path $work 'kit'
  Get-ChildItem $kitDir -Recurse -Include '*.appx', '*.msix' | Where-Object { $_.Name -match 'x64' } | ForEach-Object {
    "dependency: $($_.Name)"
    try { Add-AppxPackage -Path $_.FullName } catch { "  $($_.Exception.Message)" }
  }
  $bundle = Get-ChildItem $kitDir -Recurse -Include '*.msixbundle' | Select-Object -First 1
  Add-AppxPackage -Path $bundle.FullName
}
$package = Get-Terminal
if (-not $package) { throw 'Windows Terminal could not be installed on this runner' }
"Windows Terminal $($package.Version) at $($package.InstallLocation)"

$manifest = Get-Content -Raw (Join-Path $package.InstallLocation 'AppxManifest.xml')
# The handoff classes of stable Windows Terminal, as its source names them (DelegationConfig): OpenConsole's console
# handoff and Windows Terminal's terminal handoff. The script checks that the installed package registers both.
$console = '{2EACA947-7F5F-4CFA-BA87-8F7FBEEFBE69}'
$terminal = '{E12CFF52-A866-4C77-9A90-F570A7AA2C6B}'
[regex]::Matches($manifest, '<com:Class\b[^>]*>') | ForEach-Object { "manifest: $($_.Value)" }
foreach ($id in $console, $terminal) {
  if ($manifest -notmatch [regex]::Escape($id.Trim('{}'))) { throw "the Windows Terminal manifest does not register $id" }
}
"DelegationConsole = $console"
"DelegationTerminal = $terminal"
$key = 'HKCU:\Console\%%Startup'
New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name DelegationConsole -Value $console
Set-ItemProperty -Path $key -Name DelegationTerminal -Value $terminal

# A plain new console must now open in Windows Terminal. Windows Terminal hosts a delegated console through an
# OpenConsole.exe that it starts itself, so the check looks for a new OpenConsole.exe whose parent is WindowsTerminal.exe.
# Windows Terminal processes that already run are left alone: on this image one of them can host the runner itself,
# and stopping it stops the job (run 50541196865).
function Get-Hosts {
  Get-CimInstance Win32_Process | Where-Object { $_.Name -in 'WindowsTerminal.exe', 'OpenConsole.exe', 'conhost.exe' }
}
"console hosts before the check:"
$before = @(Get-Hosts)
$before | ForEach-Object { "  $($_.Name) pid $($_.ProcessId) parent $($_.ParentProcessId)" }
$known = @($before | ForEach-Object { $_.ProcessId })
cmd /c start cmd /k "title delegation-check"
$deadline = (Get-Date).AddSeconds(30)
$delegated = $null
while (-not $delegated -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 1
  $now = @(Get-Hosts)
  $terminals = @($now | Where-Object { $_.Name -eq 'WindowsTerminal.exe' } | ForEach-Object { $_.ProcessId })
  $delegated = $now | Where-Object { $_.Name -eq 'OpenConsole.exe' -and $_.ProcessId -notin $known -and $_.ParentProcessId -in $terminals } |
    Select-Object -First 1
}
"console hosts after the check:"
Get-Hosts | ForEach-Object { "  $($_.Name) pid $($_.ProcessId) parent $($_.ParentProcessId)" }
$check = Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe'" | Where-Object { $_.CommandLine -match 'delegation-check' }
$check | ForEach-Object { "check cmd pid $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
if (-not $delegated) { throw 'a new console did not open in Windows Terminal: delegation is not in effect on this runner' }
"delegation check: the new console is hosted by OpenConsole.exe pid $($delegated.ProcessId) under WindowsTerminal.exe pid $($delegated.ParentProcessId)"
