$ErrorActionPreference = 'Continue'
$base = "http://localhost:3000/api/proxy"
$email = "flow_test_$(Get-Random)@twiggy.test"
$pw = "FlowPass1234!"
$out = "c:\Users\venka\Downloads\project A\twiggy-genie\order-flow-out.txt"
Set-Content $out ""

function Log($m) { Add-Content $out $m }

$reg = Invoke-RestMethod -Method Post -Uri "$base/auth/register" -ContentType "application/json" -Body (@{email=$email;password=$pw;name="Flow Tester";city="Bengaluru";diet="veg";allergens=@()} | ConvertTo-Json)
$h = @{ Authorization = "Bearer $($reg.token)" }
Log "register ok"

$null = Invoke-RestMethod -Method Post -Uri "$base/cart/items" -Headers $h -ContentType "application/json" -Body (@{dish_id="D0001";quantity=1} | ConvertTo-Json)
Log "add to cart ok (D0001)"

$prev = Invoke-RestMethod -Method Post -Uri "$base/orders/preview" -Headers $h -ContentType "application/json" -Body "{}"
Log ("preview ok, total {0}, confirm {1}" -f $prev.total, ([string]$prev.confirmation_id).Substring(0,8))

$placed = Invoke-RestMethod -Method Post -Uri "$base/orders" -Headers $h -ContentType "application/json" -Body (@{confirmation_id=$prev.confirmation_id} | ConvertTo-Json)
$oid = $placed.order_id
Log ("placed ok, order {0}, eta {1}" -f ([string]$oid).Substring(0,8), $placed.eta_minutes)

$nots = Invoke-RestMethod -Method Get -Uri "$base/notifications" -Headers $h
Log ("notifications after place: count {0} unread {1}" -f $nots.notifications.Count, $nots.unread)

try {
  $null = Invoke-RestMethod -Method Get -Uri "$base/orders/$oid/rider" -Headers $h
  Log "rider unexpectedly available before pickup"
} catch {
  Log "rider route correctly refuses before pickup"
}

Start-Sleep -Seconds 20
$o = Invoke-RestMethod -Method Get -Uri "$base/orders/$oid" -Headers $h
Log ("status after 20s: {0}" -f $o.status)
$nots = Invoke-RestMethod -Method Get -Uri "$base/notifications" -Headers $h
Log ("notifications now: count {0} unread {1}" -f $nots.notifications.Count, $nots.unread)

Start-Sleep -Seconds 60
$o = Invoke-RestMethod -Method Get -Uri "$base/orders/$oid" -Headers $h
Log ("status after ~80s: {0}" -f $o.status)

Start-Sleep -Seconds 125
$o = Invoke-RestMethod -Method Get -Uri "$base/orders/$oid" -Headers $h
Log ("status after ~205s: {0}" -f $o.status)

try {
  $r = Invoke-RestMethod -Method Get -Uri "$base/orders/$oid/rider" -Headers $h
  Log ("rider assigned: {0} ({1}) at {2},{3} status {4}" -f $r.rider_name, $r.rider_phone, $r.lat, $r.lng, $r.order_status)
} catch {
  Log "rider fetch failed after OUT_FOR_DELIVERY"
}

$nots = Invoke-RestMethod -Method Get -Uri "$base/notifications" -Headers $h
foreach ($n in $nots.notifications) { Log ("  notification: {0} (read={1})" -f $n.title, $n.read) }
Log "ORDER FLOW TEST DONE"
