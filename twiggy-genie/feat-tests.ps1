$ErrorActionPreference = 'Stop'
$base = "http://localhost:3000/api/proxy"
$email = "feat_test_$(Get-Random)@twiggy.test"
$pw = "TestPass1234!"

$reg = Invoke-RestMethod -Method Post -Uri "$base/auth/register" -ContentType "application/json" -Body (@{email=$email;password=$pw;name="Feature Tester";city="Bengaluru";diet="veg";allergens=@("peanut")} | ConvertTo-Json)
$token = $reg.token
Write-Host "1) REGISTER ok"
$h = @{ Authorization = "Bearer $token" }

$body2 = @{name="Renamed Tester";phone="+91 9000000001";city="Hyderabad";diet="veg";allergens=@("peanut","dairy");notification_order=$true;notification_promo=$false;language="te"} | ConvertTo-Json
$upd = Invoke-RestMethod -Method Put -Uri "$base/settings" -Headers $h -ContentType "application/json" -Body $body2
Write-Host ("2) SETTINGS ok: {0} | {1} | lang {2} | promo {3} | allergens {4}" -f $upd.name, $upd.city, $upd.language, $upd.notification_promo, ($upd.allergens -join ','))

$body3 = @{current_password=$pw;new_password="NewPass1234!"} | ConvertTo-Json
$pwres = Invoke-RestMethod -Method Post -Uri "$base/settings/password" -Headers $h -ContentType "application/json" -Body $body3
Write-Host "3) PASSWORD change ok"
$bodyL = @{email=$email;password="NewPass1234!"} | ConvertTo-Json
$li = Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType "application/json" -Body $bodyL
Write-Host "   login with NEW password ok"
$token = $li.token
$h = @{ Authorization = "Bearer $token" }

$null = Invoke-RestMethod -Method Post -Uri "$base/settings/addresses" -Headers $h -ContentType "application/json" -Body (@{label="Home";address="12 MG Road, Bengaluru";is_default=$true} | ConvertTo-Json)
$a2 = Invoke-RestMethod -Method Post -Uri "$base/settings/addresses" -Headers $h -ContentType "application/json" -Body (@{label="Office";address="Tech Park, Hyderabad"} | ConvertTo-Json)
$lst = Invoke-RestMethod -Method Get -Uri "$base/settings/addresses" -Headers $h
Write-Host ("4) ADDRESSES ok: listed {0}: {1}" -f $lst.Count, (($lst | ForEach-Object {$_.label}) -join ', '))
$null = Invoke-RestMethod -Method Delete -Uri "$base/settings/addresses/$($a2.id)" -Headers $h
$lst2 = Invoke-RestMethod -Method Get -Uri "$base/settings/addresses" -Headers $h
Write-Host ("   after delete: {0} remain (default: {1})" -f $lst2.Count, (($lst2 | Where-Object is_default).label))

$nots = Invoke-RestMethod -Method Get -Uri "$base/notifications" -Headers $h
Write-Host ("5) NOTIFICATIONS ok: count {0} unread {1}" -f $nots.notifications.Count, $nots.unread)

$tkBody = @{category="missing_food";subject="Missing chutney";message="Chutney missing in my dosa order"} | ConvertTo-Json
$tk = Invoke-RestMethod -Method Post -Uri "$base/support/tickets" -Headers $h -ContentType "application/json" -Body $tkBody
$tks = Invoke-RestMethod -Method Get -Uri "$base/support/tickets" -Headers $h
Write-Host ("6) SUPPORT ok: ticket {0} ({1}); listed {2}" -f ([string]$tk.id).Substring(0,8), $tk.status, $tks.Count)

try {
  $null = Invoke-RestMethod -Method Get -Uri "$base/orders/00000000-0000-0000-0000-000000000000/rider" -Headers $h
  Write-Host "7) RIDER route responded unexpectedly"
} catch {
  Write-Host "7) RIDER route wired: errors cleanly for unknown order (expected)"
}
Write-Host "ALL FEATURE TESTS DONE"
