$pages = @("/", "/restaurant", "/rider", "/orders", "/notifications", "/help", "/settings", "/orders/00000000-0000-0000-0000-000000000000/track")
foreach ($p in $pages) {
  try {
    $r = Invoke-WebRequest ("http://localhost:3000" + $p) -UseBasicParsing -TimeoutSec 30
    Write-Host ("{0} HTTP {1}" -f $p, $r.StatusCode)
  } catch {
    Write-Host ("{0} FAIL {1}" -f $p, $_.Exception.Message)
  }
}
Write-Host "PAGE CHECKS DONE"
