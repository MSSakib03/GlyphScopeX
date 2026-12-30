// What Windows itself does when a font is put in for one person: a value under the Fonts key of that person, and word to the running programs. It goes
// through Windows PowerShell with one fixed script; what differs from call to call goes in as JSON, never as a part of the script.
const path = require('path');
const { execFile } = require('child_process');

const FONTS_KEY = 'Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts';

const SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$ask = [Console]::In.ReadToEnd() | ConvertFrom-Json
function Read-FontKey($root) {
  $k = $root.OpenSubKey($ask.key, $false)
  if ($k) { try { foreach ($n in $k.GetValueNames()) { @{ name = [string]$n; file = [string]$k.GetValue($n) } } } finally { $k.Close() } }
}
$told = $false
if ($ask.does -eq 'change') {
  $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($ask.key)
  try {
    if ($ask.put) { $was = $k.GetValue($ask.put.name); if ($was -and -not (@($ask.take) | Where-Object { $_.name -eq $ask.put.name -and $_.file -eq $was })) { throw 'TAKEN' } }
    foreach ($t in @($ask.take)) { if ($t -and $k.GetValue($t.name) -eq $t.file) { $k.DeleteValue($t.name, $false) } }
    if ($ask.put) { $k.SetValue($ask.put.name, $ask.put.file, [Microsoft.Win32.RegistryValueKind]::String) }
  } finally { $k.Close() }
  if ($ask.tell) {
    try {
      $w = Add-Type -PassThru -Name Fonts -Namespace Gsx -MemberDefinition '
[DllImport("gdi32.dll", CharSet = CharSet.Unicode)] public static extern int AddFontResourceW(string file);
[DllImport("gdi32.dll", CharSet = CharSet.Unicode)] public static extern bool RemoveFontResourceW(string file);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeoutW(IntPtr window, uint message, UIntPtr w, IntPtr l, uint flags, uint ms, out UIntPtr result);'
      foreach ($t in @($ask.take)) { if ($t) { for ($i = 0; $i -lt 20 -and $w::RemoveFontResourceW($t.file); $i++) { } } }
      if ($ask.put) { $told = $w::AddFontResourceW($ask.put.file) -gt 0 } else { $told = $true }
      $r = [UIntPtr]::Zero
      [void]$w::SendMessageTimeoutW([IntPtr]0xffff, 0x1D, [UIntPtr]::Zero, [IntPtr]::Zero, 2, 200, [ref]$r)
    } catch { $told = $false }
  }
}
$own = @(Read-FontKey ([Microsoft.Win32.Registry]::CurrentUser)); $all = @()
if ($ask.machine) { $all = @(Read-FontKey ([Microsoft.Win32.Registry]::LocalMachine)) }
[Console]::Out.Write((ConvertTo-Json -Compress -Depth 4 @{ told = $told; own = $own; machine = $all }))
`;

const ascii = (s) => s.replace(/[^\x20-\x7E]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const run = (ask) => new Promise((resolve, reject) => {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const child = execFile(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', SCRIPT], { windowsHide: true, timeout: 60000, maxBuffer: 1 << 25, encoding: 'utf8' }, (err, out, wrong) => {
    if (err) { reject(Object.assign(new Error(/TAKEN/.test(wrong) ? 'another font stands under this name already' : `Windows did not take it (${String(wrong || err.message).split('\n')[0].trim().slice(0, 160)})`), { unsure: !!err.killed })); return; } // (stopped halfway: it may have been done)
    try { const got = JSON.parse(out); resolve({ told: !!got.told, own: [].concat(got.own || []), machine: [].concat(got.machine || []) }); } catch { reject(Object.assign(new Error('Windows gave no answer that could be read'), { unsure: true })); }
  });
  child.stdin.on('error', () => {}); child.stdin.end(ascii(JSON.stringify(ask)));
});

/** @param key  the key under HKEY_CURRENT_USER the fonts stand in; another one, and `tell` off, when it is only tried out */
const windowsFonts = ({ key = FONTS_KEY, tell = true } = {}) => ({
  /** The fonts Windows knows: { own, machine }, each [{ name, file }]. */
  list: ({ machine = false } = {}) => run({ does: 'list', key, machine }),
  /** Take values away ([{ name, file }], only where the file is still that one) and put one in, and tell the running programs. */
  change: ({ take = [], put = null }) => run({ does: 'change', key, take, put, tell }),
});

module.exports = { windowsFonts, FONTS_KEY };
