foreach ($p in @("/", "/settings", "/help", "/notifications", "/orders", "/cart", "/login", "/restaurants/R001", "/orders/00000000-0000-0000-0000-000000000000/track")) {
  try {
    $r = Invoke-WebRequest ("http://localhost:3000" + $p) -UseBasicParsing -TimeoutSec 25
    Write-Host ("{0} HTTP {1}" -f $p, $r.StatusCode)
  } catch {
    Write-Host ("{0} FAIL {1}" -f $p, $_.Exception.Message)
  }
}
Write-Host "PAGE TESTS DONE"
