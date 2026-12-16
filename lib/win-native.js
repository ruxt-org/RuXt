'use strict';
// Windows-only jobs done through PowerShell: folder picker, Recycle Bin, yes/no question,
// lock and idle check, and pasting the connect text into Cursor. Every call is asynchronous,
// so RuXt keeps answering while a window is open. Values are passed as environment variables,
// never inside the script text.
const { execFile } = require('child_process');

function runPs(script, { env = {}, timeout = 15000 } = {}) {
  const full = `$ProgressPreference = 'SilentlyContinue'\n[Console]::OutputEncoding = [Text.Encoding]::UTF8\n${script}`;
  const encoded = Buffer.from(full, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded],
      { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 1024 * 1024, env: { ...process.env, ...env } },
      (error, stdout) => {
        if (!error) return resolve(String(stdout || '').trim());
        // The default message repeats the whole encoded script; say something a person can read.
        reject(Error(error.killed ? 'Windows took too long to answer.' : 'Windows PowerShell could not do this. It may be blocked on this PC.'));
      });
  });
}

// An invisible window the dialogs belong to, so they open in front. It is shown first because Windows
// hides the first window of a program that was started hidden, as this one is.
const OWNER = `$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true; $owner.ShowInTaskbar = $false; $owner.Opacity = 0; $owner.StartPosition = 'CenterScreen'
$owner.Show(); $owner.Activate()`;

// The folder the user picked, or '' when they cancelled.
function pickFolder(prompt) {
  return runPs(`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
${OWNER}
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = $env:RUXT_PROMPT
if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }
$dialog.Dispose(); $owner.Dispose()
`, { env: { RUXT_PROMPT: prompt }, timeout: 120000 });
}

// Network and removable drives have no Recycle Bin: Windows would delete the item for good, so refuse.
async function moveToRecycleBin(target) {
  const out = await runPs(`
$ErrorActionPreference = 'Stop'
$p = $env:RUXT_TARGET
$drive = New-Object System.IO.DriveInfo ([IO.Path]::GetPathRoot($p))
if ($drive.DriveType -ne [IO.DriveType]::Fixed) { [Console]::Out.Write('no-bin'); exit 0 }
Add-Type -AssemblyName Microsoft.VisualBasic
if (Test-Path -LiteralPath $p -PathType Container) {
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
} else {
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
}
[Console]::Out.Write('moved')
`, { env: { RUXT_TARGET: target }, timeout: 60000 });
  if (out === 'no-bin') throw Error('This drive has no Recycle Bin, so RuXt will not remove the item.');
  if (out !== 'moved') throw Error('The move to the Recycle Bin could not be confirmed.');
}

// A real Windows question box. True only when the user pressed Yes.
async function askYesNo(title, question) {
  const out = await runPs(`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
${OWNER}
$answer = [System.Windows.Forms.MessageBox]::Show($owner, $env:RUXT_QUESTION, $env:RUXT_TITLE, 'YesNo', 'Question', 'Button2')
$owner.Dispose()
[Console]::Out.Write([string]$answer)
`, { env: { RUXT_TITLE: title, RUXT_QUESTION: question }, timeout: 120000 });
  return out === 'Yes';
}

// LogonUI shows the lock screen; only the one in this user's own session counts.
async function lockAndIdle() {
  try {
    const parsed = JSON.parse(await runPs(`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RuxtIdle {
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
  public static long Ms() {
    LASTINPUTINFO info = new LASTINPUTINFO();
    info.cbSize = (uint)Marshal.SizeOf(info);
    if (!GetLastInputInfo(ref info)) return 0;
    return (long)unchecked((uint)Environment.TickCount - info.dwTime);
  }
}
"@
$session = (Get-Process -Id $PID).SessionId
$locked = [bool](Get-Process -Name LogonUI -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $session })
[Console]::Out.Write((@{ locked = $locked; idleMs = [RuxtIdle]::Ms() } | ConvertTo-Json -Compress))
`));
    return { locked: Boolean(parsed.locked), idleMs: Math.max(0, Number(parsed.idleMs) || 0) };
  } catch (_) { return { locked: false, idleMs: 0 }; }
}

// Pastes text into Cursor's chat box and puts the user's clipboard text back. True only when
// Cursor itself was the window in front; otherwise nothing is typed anywhere.
async function pasteIntoCursor(text) {
  try {
    return await runPs(`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RuxtFront {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  public static int Pid() { uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); return (int)pid; }
}
"@
function Test-CursorInFront { try { (Get-Process -Id ([RuxtFront]::Pid())).ProcessName -eq 'Cursor' } catch { $false } }
Add-Type -AssemblyName System.Windows.Forms
$shell = New-Object -ComObject WScript.Shell
$front = $false
for ($i = 0; $i -lt 16 -and -not $front; $i++) {
  Start-Sleep -Milliseconds 500
  $app = Get-Process -Name Cursor -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($app) { $shell.AppActivate($app.Id) | Out-Null; Start-Sleep -Milliseconds 200; $front = Test-CursorInFront }
}
if (-not $front) { [Console]::Out.Write('not-in-front'); exit 0 }
Start-Sleep -Milliseconds 2200
$data = [System.Windows.Forms.Clipboard]::GetDataObject()
$hasText = [System.Windows.Forms.Clipboard]::ContainsText()
if ($data -and $data.GetFormats().Count -gt 0 -and -not $hasText) { [Console]::Out.Write('clipboard-in-use'); exit 0 }
$before = if ($hasText) { [System.Windows.Forms.Clipboard]::GetText() } else { '' }
$done = $false
try {
  [System.Windows.Forms.Clipboard]::SetText($env:RUXT_TEXT)
  if (Test-CursorInFront) {
    $shell.SendKeys('^l'); Start-Sleep -Milliseconds 500
    if (Test-CursorInFront) { $shell.SendKeys('^v'); Start-Sleep -Milliseconds 500; $done = $true }
  }
} finally {
  if ($before) { [System.Windows.Forms.Clipboard]::SetText($before) } else { [System.Windows.Forms.Clipboard]::Clear() }
}
[Console]::Out.Write($(if ($done) { 'pasted' } else { 'not-in-front' }))
`, { env: { RUXT_TEXT: text }, timeout: 25000 }) === 'pasted';
  } catch (_) { return false; }
}

module.exports = { runPs, pickFolder, moveToRecycleBin, askYesNo, lockAndIdle, pasteIntoCursor };
