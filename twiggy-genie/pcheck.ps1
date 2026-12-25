$ok=0; $fail=0
foreach ($p in @("/","/chat","/orders","/notifications","/help","/settings","/login","/register","/restaurants/R001","/cart","/restaurant","/rider")) {
  try { $r = Invoke-WebRequest "http://localhost:3000$p" -UseBasicParsing -TimeoutSec 30; Write-Host "$p HTTP $($r.StatusCode)"; $ok++ }
  catch { Write-Host "$p FAIL"; $fail++ }
}
Write-Host ""
Write-Host "Result: $ok OK / $fail failed"
