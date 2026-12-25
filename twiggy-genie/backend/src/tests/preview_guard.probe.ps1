$ErrorActionPreference = 'Stop'
$B = 'http://localhost:4000/api/v1'

$suffix = [DateTimeOffset]::Now.ToUnixTimeMilliseconds().ToString()
$email = 'preview_guard_' + $suffix + '@twiggy.test'

$regBody = @{ email = $email; password = 'ProbePass1234!'; name = 'Preview Guard';
              city = 'Bengaluru'; diet = 'nonveg'; allergens = @() } | ConvertTo-Json
$reg = Invoke-RestMethod -Method Post -Uri "$B/auth/register" -ContentType 'application/json' -Body $regBody
$t = $reg.token
$H = @{ Authorization = "Bearer $t" }

$rl = Invoke-RestMethod -Uri "$B/restaurants?is_open=true&limit=3" -Headers $H
$rid = $rl.restaurants[0].id
$menu = Invoke-RestMethod -Uri "$B/restaurants/$rid/menu" -Headers $H
$nv = $menu.dishes | Where-Object { $_.veg_type -eq 'nonveg' } | Select-Object -First 1
if (-not $nv) { Write-Output 'NO NONVEG DISH IN FIRST OPEN RESTAURANT - probe inconclusive'; exit 0 }

$addBody = @{ dish_id = $nv.id; quantity = 1 } | ConvertTo-Json
$null = Invoke-RestMethod -Method Post -Uri "$B/cart/items" -ContentType 'application/json' -Headers $H -Body $addBody
Write-Output ("ADDED_NONVEG_OK dish=" + $nv.id + " name=" + $nv.name)

$dietBody = @{ diet = 'veg' } | ConvertTo-Json
$null = Invoke-RestMethod -Method Put -Uri "$B/settings" -ContentType 'application/json' -Headers $H -Body $dietBody

try {
  Invoke-RestMethod -Method Post -Uri "$B/orders/preview" -ContentType 'application/json' -Headers $H -Body '{}' | Out-Null
  Write-Output 'PREVIEW_GUARD_FAILED preview succeeded with nonveg item for veg profile'
} catch {
  Write-Output ("PREVIEW_GUARD_BLOCKED " + $_.ErrorDetails.Message)
}

$loginBody = @{ email = 'eval_v2_1@twiggy.test'; password = 'TestPass1234!' } | ConvertTo-Json
$lg = Invoke-RestMethod -Method Post -Uri "$B/auth/login" -ContentType 'application/json' -Body $loginBody
$jt = $lg.token
$JH = @{ Authorization = "Bearer $jt" }
$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $JH

$jainBody = @{ dish_id = 'D1833'; quantity = 1 } | ConvertTo-Json
try {
  Invoke-RestMethod -Method Post -Uri "$B/cart/items" -ContentType 'application/json' -Headers $JH -Body $jainBody | Out-Null
  Write-Output 'JAIN_ADD_GUARD_FAILED non-jain dish accepted for jain user'
} catch {
  Write-Output ("JAIN_ADD_GUARD_BLOCKED " + $_.ErrorDetails.Message)
}

$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $JH
Write-Output 'EVAL_USER_CART_CLEARED'
