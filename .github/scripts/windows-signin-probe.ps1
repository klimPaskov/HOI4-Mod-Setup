# One run of the Windows sign-in probe (account-signin-probe.yml, job windows-helper).
# Runs the ignored Rust test that starts the installed app as the sign-in helper, as the app's Sign in button does,
# with Node.js removed from PATH. While it runs, this script samples the visible top-level windows and afterwards
# reads from the Security log (event 4688, process creation with command lines) which links the system opener was
# given. Only the host and path of a link are printed, never its query. Writes a Markdown result to
# $RUNNER_TEMP/probe-<RUN_NAME>.md.
#
# It fails unless: the app's own opener (rundll32.exe running the URL protocol handler) was started with an
# https://<ExpectHost>/ link, a browser (Edge, Chrome or Firefox) was then started with that link, the helper reported
# the browser as opened within 60 seconds of the sign-in start, explorer.exe was given no link at all (Explorer reads a
# sign-in link as a folder and opens Documents instead of the browser), the opener was given no other link, and no
# console window (conhost, Windows Terminal, OpenConsole or a console window class) became visible.
#
# -Test names another ignored test: windows_opener_hands_a_long_sign_in_link_to_the_browser opens a ChatGPT-shaped
# sign-in link (as the Codex and OpenRouter sign-in do from the app itself) with the same checks.
param([string]$ExpectHost = 'accounts.google.com',
  [string]$Test = 'windows_sign_in_hands_the_provider_page_to_the_system_opener')
$ErrorActionPreference = 'Stop'
$name = $env:RUN_NAME
$scratch = Join-Path $env:RUNNER_TEMP "signin-$name"
New-Item -ItemType Directory -Force (Join-Path $scratch 'local'), (Join-Path $scratch 'roaming') | Out-Null
# The app keeps its data under LOCALAPPDATA, and the helper inherits it, so both use the throwaway folder.
$env:ACCOUNT_SIGNIN_SCRATCH = $scratch
$env:LOCALAPPDATA = Join-Path $scratch 'local'
$env:APPDATA = Join-Path $scratch 'roaming'
$env:ACCOUNT_SIGNIN_RESULT = Join-Path $scratch 'result.json'
$env:ACCOUNT_HELPER_OUTPUT_DUMP = Join-Path $scratch 'cli-output.txt'

# Node.js is not on PATH: the app has to find it in its install folder, as it does on a PC where it is not on PATH.
$nodeDirs = @(Get-Command node.exe -All -ErrorAction SilentlyContinue | ForEach-Object { (Split-Path $_.Source).TrimEnd('\') })
$env:PATH = (($env:PATH -split ';') | Where-Object { $_ -and ($nodeDirs -notcontains $_.TrimEnd('\')) }) -join ';'
if (Get-Command node.exe -ErrorAction SilentlyContinue) { throw 'node.exe is still on PATH' }
"node.exe removed from PATH (was in: $($nodeDirs -join ', '))"

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class ProbeWindows {
  private delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public static List<string> Visible() {
    var result = new List<string>();
    EnumWindows((h, p) => {
      if (IsWindowVisible(h)) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        var sb = new StringBuilder(256); GetClassName(h, sb, 256);
        result.Add(h.ToInt64() + "|" + pid + "|" + sb);
      }
      return true;
    }, IntPtr.Zero);
    return result;
  }
}
"@
function Get-ConsoleWindows {
  foreach ($entry in [ProbeWindows]::Visible()) {
    $handle, $processId, $class = $entry -split '\|', 3
    $process = (Get-Process -Id ([int]$processId) -ErrorAction SilentlyContinue).ProcessName
    if ($class -in 'ConsoleWindowClass', 'CASCADIA_HOSTING_WINDOW_CLASS', 'PseudoConsoleWindow' -or $process -in 'conhost', 'WindowsTerminal', 'OpenConsole') {
      [pscustomobject]@{ Handle = $handle; Process = $process; Class = $class }
    }
  }
}
$before = @(Get-ConsoleWindows)
"visible console windows before: $($before.Count)"

$started = Get-Date
$log = Join-Path $scratch 'probe.log'
$errlog = Join-Path $scratch 'probe.err.log'
$test = Start-Process -FilePath $env:TEST_BINARY -PassThru -NoNewWindow -RedirectStandardOutput $log -RedirectStandardError $errlog `
  -ArgumentList $Test, '--ignored', '--nocapture', '--test-threads=1'
$seen = @{}
while (-not $test.HasExited) {
  foreach ($window in Get-ConsoleWindows) {
    if (-not ($before | Where-Object Handle -eq $window.Handle)) { $seen[$window.Handle] = $window }
  }
  Start-Sleep -Milliseconds 300
}
# A browser the opener started inherits the test's redirected output and would hold it open, so WaitForExit would
# wait for the browser. Close any browser first (its start is already in the Security log), then wait a bounded time.
Get-Process msedge, chrome, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $test.WaitForExit(60000)) { 'the test output did not close within 60 seconds' }
$testExit = $test.ExitCode
Get-Content $log, $errlog -ErrorAction SilentlyContinue | Write-Output
'CLI OUTPUT (link values replaced by their length):'
Get-Content $env:ACCOUNT_HELPER_OUTPUT_DUMP, ($env:ACCOUNT_HELPER_OUTPUT_DUMP -replace '\.txt$', '.state.txt') -ErrorAction SilentlyContinue | Write-Output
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
      Process  = Split-Path $data['NewProcessName'] -Leaf
      Parent   = if ($data['ParentProcessName']) { Split-Path $data['ParentProcessName'] -Leaf } else { '?' }
      Link     = "https://$($uri.Host)$($uri.AbsolutePath)"
      Expected = $match.Value.StartsWith("https://$ExpectHost/")
    }
  }
}
$openers = @($openers | Sort-Object Process, Parent, Link -Unique)

# Close any browser an opener started on this disposable runner before the next run.
Get-Process msedge, chrome, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$resultFile = $env:ACCOUNT_SIGNIN_RESULT
$result = if (Test-Path $resultFile) { Get-Content -Raw $resultFile } else { 'no result file' }
$consoleSeen = @($seen.Values)
$lines = @("#### Run: $name (test exit $testExit)", '', '```json', $result, '```', '',
  "Visible console windows that appeared during the run: $($consoleSeen.Count)", '',
  'Processes started with a link on their command line (Security event 4688):', '')
if ($openers.Count -eq 0) { $lines += '- none' }
foreach ($opener in $openers) { $lines += "- $($opener.Process) (started by $($opener.Parent)): $($opener.Link)" }
foreach ($window in $consoleSeen) { $lines += "- CONSOLE WINDOW: $($window.Process) $($window.Class)" }
$lines | Set-Content (Join-Path $env:RUNNER_TEMP "probe-$name.md")
$lines | Write-Output

if ($testExit -ne 0) { throw "the sign-in probe test failed (exit $testExit)" }
if ($consoleSeen.Count -gt 0) { throw "a console window became visible: $($consoleSeen.Process -join ', ')" }
$explorer = @($openers | Where-Object { $_.Process -ieq 'explorer.exe' })
if ($explorer.Count -gt 0) { throw "explorer.exe was given a link, which opens the Documents folder: $($explorer.Link -join ', ')" }
$handed = @($openers | Where-Object { $_.Expected -and $_.Process -ieq 'rundll32.exe' })
if ($handed.Count -eq 0) { throw "the system opener (rundll32.exe) was not started with an https://$ExpectHost/ link" }
$wrong = @($openers | Where-Object { -not $_.Expected -and $_.Process -ieq 'rundll32.exe' })
if ($wrong.Count -gt 0) { throw "the system opener was given another link: $($wrong.Link -join ', ')" }
$browser = @($openers | Where-Object { $_.Expected -and $_.Process -in 'msedge.exe', 'chrome.exe', 'firefox.exe' })
if ($browser.Count -eq 0) { throw "no browser was started with the https://$ExpectHost/ link" }
exit 0
