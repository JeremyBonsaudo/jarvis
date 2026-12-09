# Prints the Spotify track from the Windows media session (SMTC) as one JSON line each time it changes.
# With -Cmd toggle|play|pause|next|prev it sends that command to Spotify and exits.
param([string]$Cmd)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Await($op, [Type]$type) {
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $t.Wait(-1) | Out-Null
  $t.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

function Send-Cmd([string]$c) {
  $s = $mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -like '*Spotify*' } | Select-Object -First 1
  if ($s) {
    $op = switch ($c) {
      'toggle' { $s.TryTogglePlayPauseAsync() } 'play' { $s.TryPlayAsync() } 'pause' { $s.TryPauseAsync() }
      'next' { $s.TrySkipNextAsync() } 'prev' { $s.TrySkipPreviousAsync() }
    }
    if ($op) { $null = Await $op ([bool]) }
  }
}

if ($Cmd) {
  Send-Cmd $Cmd
  exit
}

# Watch mode also takes commands on stdin, one per line, so a click needs no new PowerShell.
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$pending = $in.ReadLineAsync()

$last = ''
$track = ''
$art = $null
while ($true) {
  $now = $null
  try {
    $s = $mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -like '*Spotify*' } | Select-Object -First 1
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      if ($p.Title) {
        if ("$($p.Title)|$($p.Artist)" -ne $track) {
          $track = "$($p.Title)|$($p.Artist)"
          $art = $null
          if ($p.Thumbnail) {
            try {
              $stream = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
              # PS 5.1 sees the stream as a bare __ComObject: go through the interfaces by reflection.
              $size = [Windows.Storage.Streams.IRandomAccessStream].GetProperty('Size').GetValue($stream)
              $type = [Windows.Storage.Streams.IContentTypeProvider].GetProperty('ContentType').GetValue($stream)
              $reader = [Windows.Storage.Streams.DataReader].GetConstructor(@([Windows.Storage.Streams.IInputStream])).Invoke(@($stream))
              $null = Await ($reader.LoadAsync([uint32]$size)) ([uint32])
              $bytes = New-Object byte[] $size
              $reader.ReadBytes($bytes)
              $art = "data:$type;base64," + [Convert]::ToBase64String($bytes)
            } catch {}
          }
        }
        $now = @{
          title   = $p.Title
          artist  = $p.Artist
          album   = $p.AlbumTitle
          playing = "$($s.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing'
          art     = $art
        }
      }
    }
  } catch {}
  $line = if ($now) { $now | ConvertTo-Json -Compress } else { 'null' }
  if ($line -ne $last) {
    $last = $line
    [Console]::Out.WriteLine($line)
    [Console]::Out.Flush()
  }
  # Wakes up at once on a command instead of sleeping the full second.
  if ($pending.Wait(1000)) {
    $c = $pending.Result
    if ($null -eq $c) { exit } # stdin closed: Jarvis is gone
    try { Send-Cmd $c.Trim() } catch {}
    $pending = $in.ReadLineAsync()
    Start-Sleep -Milliseconds 150 # let Spotify update its media session
  }
}
