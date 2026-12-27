# Shows the game in a window of its own: a private Microsoft Edge, on a page that this script serves from 127.0.0.1.
#
# "open.ps1 <folder>" starts a hidden copy of itself and ends once the window is up. The copy stands alone because the app may
# end a session, with all it started, while the person still plays. It ends when the window closes.
# The mod leaves the progress to start from in start.json. The copy keeps the newest in window.json and holds that file open:
# nobody can move it while the window lives, and that is how the mod knows.
# "open.ps1 <folder> -Store <file>" is for an icon on the desktop: with no mod to leave start.json, it takes the newest progress
# itself, from the last window if the mod has not collected that yet, or else from the mod's store. With neither it stops, as a
# game started from nothing would replace the progress.
param([Parameter(Mandatory)] [string] $Folder, [switch] $Serve, [string] $Store)
$ErrorActionPreference = 'Stop'
$start = "$Folder\start.json"

if ($Store) {
  $shell = New-Object -ComObject WScript.Shell
  trap { $null = $shell.Popup("Blocks could not open. Open it in Claude once, then try again. It also needs Microsoft Edge.`n`n$_", 0, 'Blocks', 48); exit 1 }
  $from = $Store
  if (Test-Path "$Folder\window.json") {
    $from = "$Folder\window.json"
    try { [IO.File]::Open($from, 'Open', 'ReadWrite', 'None').Dispose() } catch [IO.IOException] { $null = $shell.AppActivate('Blocks'); exit 0 } # it is open already
  }
  if (-not (Get-Content $from -Raw -Encoding UTF8 | ConvertFrom-Json).save.v) { throw 'No progress was found.' }
  $null = New-Item $Folder -ItemType Directory -Force
  Copy-Item $from $start
}

if (-not $Serve) {
  $copy = Start-Process powershell.exe -PassThru -WindowStyle Hidden -ArgumentList "-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File `"$PSCommandPath`" `"$Folder`" -Serve"
  while (Test-Path $start) { # the copy removes it once the window is up
    if ($copy.HasExited) { if ($Store) { throw 'The window did not start.' }; exit 1 }
    Start-Sleep -Milliseconds 100
  }
  exit 0
}

# Only these files are served, by these names.
$root = Split-Path $PSScriptRoot
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8' }
$files = @{}
foreach ($file in Get-ChildItem "$root\hooks", "$root\window" -Recurse -File) {
  if ($types[$file.Extension]) { $files[$file.FullName.Substring($root.Length).Replace('\', '/')] = $file }
}

$bytes = New-Object byte[] 24
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$token = [BitConverter]::ToString($bytes).Replace('-', '')
foreach ($try in 1..20) {
  $address = "127.0.0.1:$(Get-Random -Minimum 49152 -Maximum 65536)"
  $listener = New-Object Net.HttpListener
  $listener.Prefixes.Add("http://$address/")
  try { $listener.Start(); break } catch { if ($try -eq 20) { throw } } # another program has that port
}

$held = [IO.File]::Open("$Folder\window.json", 'Create', 'ReadWrite', 'Read')
function Save-Progress([byte[]] $json) {
  $script:newest = $json
  $held.Position = 0
  $held.Write($json, 0, $json.Length)
  $held.SetLength($json.Length)
  $held.Flush($true)
}
Save-Progress ([IO.File]::ReadAllBytes($start))

$options = "--app=http://$address/window/index.html?$token --user-data-dir=`"$Folder\edge`" --no-first-run --no-default-browser-check" +
  ' --disable-sync --disable-extensions --disable-background-mode --disable-background-networking --disable-component-update'
if (-not (Test-Path "$Folder\edge")) { $options += ' --window-size=440,760' } # after that Edge remembers size and place
$edge = Start-Process msedge.exe -PassThru -ArgumentList $options
Remove-Item $start

$policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
$next = $listener.GetContextAsync()
while (-not $edge.HasExited) {
  if (-not $next.AsyncWaitHandle.WaitOne(200)) { continue }
  $asked = $next.Result.Request
  $answer = $next.Result.Response
  $next = $listener.GetContextAsync()
  try {
    $path = $asked.Url.AbsolutePath
    $way = "$($asked.HttpMethod) $path"
    $isPage = $way -ceq 'GET /window/index.html' -and $asked.Url.Query -ceq "?$token"
    $body = $null
    $answer.Headers['Cache-Control'] = 'no-store'
    $answer.Headers['Content-Security-Policy'] = $policy
    $answer.Headers['Referrer-Policy'] = 'no-referrer'
    $answer.Headers['X-Content-Type-Options'] = 'nosniff'
    if ($asked.UserHostName -cne $address -or -not ($isPage -or $asked.Cookies['key'].Value -ceq $token)) {
      $answer.StatusCode = 403
    } elseif ($way -ceq 'GET /save') {
      $answer.ContentType = 'application/json'
      $body = $newest
    } elseif ($way -ceq 'POST /save' -and $asked.Headers['Origin'] -ceq "http://$address" -and $asked.ContentLength64 -gt 0 -and $asked.ContentLength64 -le 200000) {
      $sent = New-Object IO.MemoryStream
      $asked.InputStream.CopyTo($sent)
      Save-Progress $sent.ToArray()
      $answer.StatusCode = 204
    } elseif ($asked.HttpMethod -ceq 'GET' -and $files[$path]) {
      if ($isPage) { $answer.Headers['Set-Cookie'] = "key=$token; HttpOnly; SameSite=Strict; Path=/" }
      $answer.ContentType = $types[$files[$path].Extension]
      $body = [IO.File]::ReadAllBytes($files[$path].FullName)
    } else {
      $answer.StatusCode = 404
    }
    if ($body) { $answer.OutputStream.Write($body, 0, $body.Length) }
  } catch {
    $answer.StatusCode = 500 # the page sends it again
  } finally {
    try { $answer.Close() } catch {} # the page has gone
  }
}
