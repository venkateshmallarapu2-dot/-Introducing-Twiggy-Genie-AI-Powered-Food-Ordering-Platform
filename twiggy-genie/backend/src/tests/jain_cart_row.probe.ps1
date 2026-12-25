$ErrorActionPreference = 'Stop'
$B = 'http://localhost:4000/api/v1'

$loginBody = @{ email = 'eval_v2_1@twiggy.test'; password = 'TestPass1234!' } | ConvertTo-Json
$lg = Invoke-RestMethod -Method Post -Uri "$B/auth/login" -ContentType 'application/json' -Body $loginBody
$t = $lg.token
$H = @{ Authorization = "Bearer $t" }

$prof = Invoke-RestMethod -Uri "$B/auth/profile" -Headers $H
Write-Output ("PROFILE diet=" + $prof.diet)

$cart = Invoke-RestMethod -Uri "$B/cart" -Headers $H
foreach ($it in $cart.items) {
  Write-Output ("CART_ROW dish=$($it.dish_id) name=$($it.name) jain_friendly=$($it.jain_friendly) veg=$($it.veg_type)")
}

$flagged = $cart.items | Where-Object { -not $_.jain_friendly } | Select-Object -First 1
if (-not $flagged) { Write-Output 'NO_FLAGGED_ROWS'; exit 0 }

$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $H
$addBody = @{ dish_id = $flagged.dish_id; quantity = 1 } | ConvertTo-Json
try {
  $null = Invoke-RestMethod -Method Post -Uri "$B/cart/items" -ContentType 'application/json' -Headers $H -Body $addBody
  Write-Output ("RE_ADD_ACCEPTED dish=$($flagged.dish_id) - backend guard did NOT block a non-jain dish for a jain user")
} catch {
  Write-Output ("RE_ADD_BLOCKED dish=$($flagged.dish_id) - " + $_.ErrorDetails.Message)
}
$null = Invoke-RestMethod -Method Delete -Uri "$B/cart" -Headers $H
Write-Output 'CART_CLEARED'
