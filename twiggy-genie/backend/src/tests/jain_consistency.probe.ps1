$ErrorActionPreference = 'Stop'
$B = 'http://localhost:4000/api/v1'

$loginBody = @{ email = 'eval_v2_1@twiggy.test'; password = 'TestPass1234!' } | ConvertTo-Json
$lg = Invoke-RestMethod -Method Post -Uri "$B/auth/login" -ContentType 'application/json' -Body $loginBody
$t = $lg.token
$H = @{ Authorization = "Bearer $t" }

$prof = Invoke-RestMethod -Uri "$B/auth/profile" -Headers $H
Write-Output ("PROFILE diet=" + $prof.diet)

$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $H

# Where does dish D1833 live? Find its restaurant through any menu listing.
$rl = Invoke-RestMethod -Uri "$B/restaurants?limit=200" -Headers $H
$found = $null
foreach ($r in $rl.restaurants) {
  $m = Invoke-RestMethod -Uri ("$B/restaurants/" + $r.id + "/menu") -Headers $H
  $hit = $m.dishes | Where-Object { $_.id -eq 'D1833' }
  if ($hit) { $found = $hit; break }
}
if (-not $found) { Write-Output 'D1833_NOT_FOUND_IN_MENUS'; exit 0 }
Write-Output ("DISH jain_friendly=" + $found.jain_friendly + " veg_type=" + $found.veg_type)

$addBody = @{ dish_id = 'D1833'; quantity = 1 } | ConvertTo-Json
$accepted = $true
try {
  $null = Invoke-RestMethod -Method Post -Uri "$B/cart/items" -ContentType 'application/json' -Headers $H -Body $addBody
} catch { $accepted = $false; Write-Output ("ADD_BLOCKED " + $_.ErrorDetails.Message) }

if ($accepted) {
  $cart = Invoke-RestMethod -Uri "$B/cart" -Headers $H
  $it = $cart.items | Where-Object { $_.dish_id -eq 'D1833' }
  Write-Output ("CART_ITEM jain_friendly=" + $it.jain_friendly + " veg_type=" + $it.veg_type)
  $expectBlock = ($found.jain_friendly -eq $false) -and ($prof.diet -eq 'jain')
  if ($expectBlock) { Write-Output 'CONSISTENCY_FAILED add accepted although dish is not jain-friendly' }
  else { Write-Output 'CONSISTENCY_OK add accepted and dish is jain-safe' }
} else {
  Write-Output 'CONSISTENCY_OK add blocked for unsafe dish'
}

$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $H
Write-Output 'CART_CLEARED'
