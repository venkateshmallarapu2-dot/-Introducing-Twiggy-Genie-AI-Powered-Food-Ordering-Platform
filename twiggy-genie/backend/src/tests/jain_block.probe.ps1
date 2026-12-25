$ErrorActionPreference = 'Stop'
$B = 'http://localhost:4000/api/v1'

$loginBody = @{ email = 'eval_v2_1@twiggy.test'; password = 'TestPass1234!' } | ConvertTo-Json
$lg = Invoke-RestMethod -Method Post -Uri "$B/auth/login" -ContentType 'application/json' -Body $loginBody
$t = $lg.token
$H = @{ Authorization = "Bearer $t" }
$prof = Invoke-RestMethod -Uri "$B/auth/profile" -Headers $H
Write-Output ("PROFILE diet=" + $prof.diet)
$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $H

$rl = Invoke-RestMethod -Uri "$B/restaurants?is_open=true&limit=200" -Headers $H
$target = $null
foreach ($r in $rl.restaurants) {
  $m = Invoke-RestMethod -Uri ("$B/restaurants/" + $r.id + "/menu") -Headers $H
  $hit = $m.dishes | Where-Object { $_.veg_type -eq 'veg' -and $_.jain_friendly -eq $false } | Select-Object -First 1
  if ($hit) { $target = $hit; Write-Output ("FOUND restaurant=" + $r.id + " dish=" + $hit.id + " name=" + $hit.name); break }
}
if (-not $target) { Write-Output 'NO_NON_JAIN_VEG_DISH_FOUND'; exit 0 }

$addBody = @{ dish_id = $target.id; quantity = 1 } | ConvertTo-Json
try {
  $null = Invoke-RestMethod -Method Post -Uri "$B/cart/items" -ContentType 'application/json' -Headers $H -Body $addBody
  Write-Output ("RESULT ADD_ACCEPTED_FOR_JAIN_USER dish=" + $target.id)
} catch {
  Write-Output ("RESULT ADD_BLOCKED_FOR_JAIN_USER dish=" + $target.id + " resp=" + $_.ErrorDetails.Message)
}
$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $H
Write-Output 'CART_CLEARED'
