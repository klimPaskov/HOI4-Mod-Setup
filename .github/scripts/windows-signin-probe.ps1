# One run of the Windows Gemini sign-in probe (account-signin-probe.yml, job windows-helper).
# Runs the ignored Rust test that starts the built app as the sign-in helper, then reads from the Security log
# (event 4688, process creation with command lines) which links the CLI's browser opener was given. Only the host
# and path of a link are printed, never its query. Writes a Markdown result to $RUNNER_TEMP/probe-<RUN_NAME>.md.
param([switch]$RequireOpener, [string]$ExpectHost = 'accounts.google.com')
$ErrorActionPreference = 'Stop'
$name = $env:RUN_NAME
$scratch = Join-Path $env:RUNNER_TEMP "signin-$name"
New-Item -ItemType Directory -Force (Join-Path $scratch 'local'), (Join-Path $scratch 'roaming') | Out-Null
# The app keeps its data under LOCALAPPDATA, and the helper inherits it, so both use the throwaway folder.
$env:ACCOUNT_SIGNIN_SCRATCH = $scratch
$env:LOCALAPPDATA = Join-Path $scratch 'local'
$env:APPDATA = Join-Path $scratch 'roaming'
$env:ACCOUNT_SIGNIN_RESULT = Join-Path $scratch 'result.json'
$env:ACCOUNT_HELPER_SCREEN_DUMP = Join-Path $scratch 'screen.txt'
$started = Get-Date
& $env:TEST_BINARY windows_sign_in_probe --ignored --nocapture --test-threads=1 2>&1 | Tee-Object -FilePath (Join-Path $scratch 'probe.log')
$testExit = $LASTEXITCODE
Start-Sleep -Seconds 3

$openers = @()
$events = @(Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4688; StartTime = $started } -ErrorAction SilentlyContinue)
foreach ($record in $events) {
  $xml = [xml]$record.ToXml()
  $data = @{}
  foreach ($item in $xml.Event.EventData.Data) { $data[$item.Name] = $item.'#text' }
  $commandLine = $data['CommandLine']
  if (-not $commandLine) { continue }
  $text = $commandLine
  if ($commandLine -match '-EncodedCommand\s+(\S+)') {
    try { $text += ' ' + [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Matches[1])) } catch { }
  }
  foreach ($match in [regex]::Matches($text, 'https://[^\s"''`]+')) {
    try { $uri = [Uri]$match.Value } catch { continue }
    $openers += [pscustomobject]@{
      Process = Split-Path $data['NewProcessName'] -Leaf
      Link    = "https://$($uri.Host)$($uri.AbsolutePath)"
      Expected = $match.Value.StartsWith("https://$ExpectHost/")
    }
  }
}
$openers = @($openers | Sort-Object Process, Link -Unique)
$started_names = @($events | ForEach-Object { $x = [xml]$_.ToXml(); ($x.Event.EventData.Data | Where-Object Name -eq 'NewProcessName').'#text' } | ForEach-Object { Split-Path $_ -Leaf } | Sort-Object -Unique)
"process creation events since the run started: $($events.Count); programs: $($started_names -join ', ')"

# Close the browser the CLI opened on this disposable runner before the next run.
Get-Process msedge, chrome, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$resultFile = $env:ACCOUNT_SIGNIN_RESULT
$result = if (Test-Path $resultFile) { Get-Content -Raw $resultFile } else { 'no result file' }
$lines = @("#### Run: $name (test exit $testExit)", '', '```json', $result, '```', '', "Programs started during the run: $($started_names -join ', ')", '', 'Processes started with a link on their command line (Security event 4688):', '')
if ($openers.Count -eq 0) { $lines += '- none' }
foreach ($opener in $openers) { $lines += "- $($opener.Process): $($opener.Link)" }
$lines | Set-Content (Join-Path $env:RUNNER_TEMP "probe-$name.md")
$lines | Write-Output

if ($RequireOpener) {
  if ($testExit -ne 0) { throw "the sign-in probe test failed (exit $testExit)" }
  $expected = @($openers | Where-Object { $_.Expected -and $_.Process -match '^(powershell|msedge|chrome|firefox)' })
  if ($expected.Count -eq 0) { throw "no browser opener was started with an https://$ExpectHost/ link" }
  $other = @($openers | Where-Object { -not $_.Expected -and $_.Process -match '^powershell' })
  if ($other.Count -gt 0) { throw "the browser opener was given another link: $($other.Link -join ', ')" }
}
exit 0
