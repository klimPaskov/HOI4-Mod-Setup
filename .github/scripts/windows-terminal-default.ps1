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
# The package registers its two handoff COM classes: OpenConsole's (the console) and Windows Terminal's (the terminal).
$classes = [regex]::Matches($manifest, '<com:Class\s+Id="([0-9A-Fa-f-]+)"[^>]*DisplayName="([^"]+)"') |
  ForEach-Object { [pscustomobject]@{ Id = "{$($_.Groups[1].Value.ToUpper())}"; Name = $_.Groups[2].Value } }
$classes | ForEach-Object { "COM class $($_.Id): $($_.Name)" }
$console = ($classes | Where-Object { $_.Name -match 'OpenConsole' -and $_.Name -match 'Handoff' } | Select-Object -First 1).Id
$terminal = ($classes | Where-Object { $_.Name -match 'Terminal' -and $_.Name -match 'Handoff' -and $_.Name -notmatch 'OpenConsole' } | Select-Object -First 1).Id
if (-not $console -or -not $terminal) {
  [regex]::Matches($manifest, '[^\n]*(Handoff|handoff)[^\n]*') | ForEach-Object { $_.Value.Trim() }
  throw 'the Windows Terminal manifest names no console or terminal handoff class'
}
"DelegationConsole = $console"
"DelegationTerminal = $terminal"
$key = 'HKCU:\Console\%%Startup'
New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name DelegationConsole -Value $console
Set-ItemProperty -Path $key -Name DelegationTerminal -Value $terminal

# A plain new console must now open in Windows Terminal.
Get-Process WindowsTerminal -ErrorAction SilentlyContinue | Stop-Process -Force
cmd /c start cmd /k "title delegation-check"
$deadline = (Get-Date).AddSeconds(30)
$wt = $null
while (-not $wt -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 1
  $wt = Get-Process WindowsTerminal -ErrorAction SilentlyContinue
}
$hosts = Get-CimInstance Win32_Process | Where-Object { $_.Name -in 'WindowsTerminal.exe', 'OpenConsole.exe', 'conhost.exe' } |
  ForEach-Object { "$($_.Name) pid $($_.ProcessId) parent $($_.ParentProcessId)" }
$hosts
Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe'" | Where-Object { $_.CommandLine -match 'delegation-check' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-Process WindowsTerminal -ErrorAction SilentlyContinue | Stop-Process -Force
if (-not $wt) { throw 'a new console did not open in WindowsTerminal.exe: delegation is not in effect on this runner' }
"delegation check: a new console opened in WindowsTerminal.exe"
