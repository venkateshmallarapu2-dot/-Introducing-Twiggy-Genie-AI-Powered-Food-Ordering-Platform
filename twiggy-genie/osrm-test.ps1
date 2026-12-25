$url = "https://router.project-osrm.org/route/v1/driving/77.61355,13.04221;77.5946,12.9716?overview=full&geometries=polyline"
try {
  $r = Invoke-RestMethod -Uri $url -TimeoutSec 20 -Method GET
  $route = $r.routes[0]
  $km = [Math]::Round($route.distance / 1000, 1)
  $min = [Math]::Round($route.duration / 60, 0)
  Write-Host "OSRM OK: $km km, ~$min min travel | polyline chars: $($route.geometry.Length)"
} catch {
  Write-Host "OSRM FAIL: $($_.Exception.Message)"
}
