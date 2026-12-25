$body = '{"messages":[{"role":"user","content":"show me veg food under 300 in Bengaluru"}],"userContext":{"diet":"veg","allergens":[],"city":"Bengaluru"}}'
try {
  $r = Invoke-WebRequest "http://localhost:3000/api/genie" -Method POST -Body $body -ContentType "application/json" -TimeoutSec 45 -UseBasicParsing
  Write-Host "HTTP $($r.StatusCode)"
  Write-Host ($r.Content.Substring(0, [Math]::Min(400, $r.Content.Length)))
} catch {
  Write-Host "FAIL: $($_.Exception.Message)"
}
