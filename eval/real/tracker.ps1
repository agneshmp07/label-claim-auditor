# Live progress of the real-photo run. Refreshes every 20 seconds. Ctrl-C to close (the run keeps going).
$log = Join-Path $PSScriptRoot 'photo-run.log'
$total = 1274
while ($true) {
  Clear-Host
  $lines = Get-Content $log
  $last = $lines | Where-Object { $_ -match '^\d+/' } | Select-Object -Last 1
  $n = if ($last) { [int]($last -split '/')[0] } else { 0 }
  $pct = [math]::Round(100 * $n / $total)
  $bar = ('#' * [math]::Floor($pct / 2)).PadRight(50, '.')
  $alive = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*photo-test*' }
  $age = [math]::Round(((Get-Date) - (Get-Item $log).LastWriteTime).TotalSeconds)
  $count = { param($p) ($lines | Select-String -Pattern $p).Count }
  Write-Host "LABEL CLAIM AUDITOR - real photo test" -ForegroundColor Cyan
  Write-Host ""
  Write-Host "  [$bar] $pct%"
  Write-Host "  $n of $total products   ($($total - $n) left, about $([math]::Round(($total - $n) / 94, 1)) hours)"
  Write-Host ""
  Write-Host "  Checked, nothing wrong : $(& $count 'done flags=0')"
  Write-Host "  Flagged                : $(& $count 'flags=[1-9]')" -ForegroundColor Yellow
  Write-Host "  Asked for a retake     : $(& $count 'retake')"
  Write-Host "  Photos disagree        : $(& $count 'invalid')"
  Write-Host "  No label photos        : $(& $count 'no labelled')"
  Write-Host ""
  if ($alive -and $age -lt 300) { Write-Host "  STATUS: WORKING (last product $age s ago)" -ForegroundColor Green }
  elseif ($alive) { Write-Host "  STATUS: running but quiet for $age s (may be waiting on the reader)" -ForegroundColor Yellow }
  else { Write-Host "  STATUS: STOPPED. Last line: $($lines[-1])" -ForegroundColor Red }
  Write-Host ""
  Write-Host "  Latest: $last"
  Start-Sleep 20
}
