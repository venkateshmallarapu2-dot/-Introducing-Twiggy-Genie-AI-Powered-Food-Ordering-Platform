$ErrorActionPreference = 'Continue'
$proxy = "http://localhost:3000/api/proxy"
$mcp = "http://localhost:4001/mcp"
$out = "c:\Users\venka\Downloads\project A\twiggy-genie\place-fix-out.txt"
Set-Content $out ""
function Log($m) { Add-Content $out $m }

$email = "placefix_$(Get-Random)@twiggy.test"
$pw = "FixPass1234!"
$reg = Invoke-RestMethod -Method Post -Uri "$proxy/auth/register" -ContentType "application/json" -Body (@{email=$email;password=$pw;name="Place Fix";city="Bengaluru";diet="veg";allergens=@()} | ConvertTo-Json)
$token = $reg.token
$h = @{ Authorization = "Bearer $token" }
Log "register ok"

# Save real lat/lng (this used to trigger the NaN smallint failure)
$null = Invoke-RestMethod -Method Put -Uri "$proxy/settings" -Headers $h -ContentType "application/json" -Body (@{lat=12.9716;lng=77.5946} | ConvertTo-Json)
Log "lat/lng saved (old NaN repro path)"

# ---- Direct placement ----
$null = Invoke-RestMethod -Method Post -Uri "$proxy/cart/items" -Headers $h -ContentType "application/json" -Body (@{dish_id="D0003";quantity=2} | ConvertTo-Json)
Log "cart add ok"
$prev = Invoke-RestMethod -Method Post -Uri "$proxy/orders/preview" -Headers $h -ContentType "application/json" -Body "{}"
Log ("preview ok: eta {0} total {1}" -f $prev.eta_minutes, $prev.total)
$placed = Invoke-RestMethod -Method Post -Uri "$proxy/orders" -Headers $h -ContentType "application/json" -Body (@{confirmation_id=$prev.confirmation_id} | ConvertTo-Json)
Log ("DIRECT PLACE ok: order {0} eta {1}" -f ([string]$placed.order_id).Substring(0,8), $placed.eta_minutes)

$orders = Invoke-RestMethod -Method Get -Uri "$proxy/orders" -Headers $h
Log ("history after direct place: {0} order(s)" -f $orders.Count)

# ---- MCP (AI chat path) placement ----
$mh = @{ "x-user-token" = $token; "Content-Type" = "application/json"; "Accept" = "application/json, text/event-stream" }
$initBody = @{jsonrpc="2.0";id=1;method="initialize";params=@{protocolVersion="2025-03-26";capabilities=@{};clientInfo=@{name="fixtest";version="1.0"}}} | ConvertTo-Json -Depth 6
$initResp = Invoke-WebRequest -Method Post -Uri $mcp -Headers $mh -Body $initBody -UseBasicParsing
$sid = $null
foreach ($k in $initResp.Headers.Keys) { if ($k -ieq "mcp-session-id") { $sid = $initResp.Headers[$k] } }
Log ("mcp initialize ok, session {0}" -f $sid)
$mh["mcp-session-id"] = $sid

$null = Invoke-WebRequest -Method Post -Uri $mcp -Headers $mh -Body (@{jsonrpc="2.0";method="notifications/initialized"} | ConvertTo-Json) -UseBasicParsing

function McpCall($name, $toolArgs) {
  $argsJson = "{}"
  if ($toolArgs -and (@($toolArgs.Keys).Count -gt 0)) { $argsJson = $toolArgs | ConvertTo-Json -Compress }
  $id = Get-Random
  $body = ('{"jsonrpc":"2.0","id":' + $id + ',"method":"tools/call","params":{"name":"' + $name + '","arguments":' + $argsJson + '}}')
  $r = Invoke-WebRequest -Method Post -Uri $mcp -Headers $mh -Body $body -UseBasicParsing
  $raw = $r.Content
  $resultJson = $null
  foreach ($line in ($raw -split "`n")) {
    $t = $line.Trim()
    if ($t.StartsWith("data:")) {
      $cand = $t.Substring(5).Trim()
      try {
        $cj = $cand | ConvertFrom-Json
        if ($cj.result -and $cj.result.content) { $resultJson = $cand }
      } catch {}
    }
  }
  if (-not $resultJson) {
    try { $j2 = $raw | ConvertFrom-Json; if ($j2.result -and $j2.result.content) { $resultJson = $j2 } } catch {}
  }
  if (-not $resultJson) { Log ("mcp raw response for {0}: {1}" -f $name, $raw); throw ("mcp call " + $name + " unparsable") }
  $j = $resultJson
  return ($j.result.content[0].text | ConvertFrom-Json)
}

$addRes = McpCall "add_to_cart" @{dish_id="D0005";quantity=1}
Log ("mcp add_to_cart ok: {0}" -f $addRes.message)
$prev2 = McpCall "preview_order" @{}
Log ("mcp preview ok: confirm {0} eta {1}" -f ([string]$prev2.confirmation_id).Substring(0,8), $prev2.eta_minutes)
$pl2 = McpCall "place_order" @{confirmation_id=$prev2.confirmation_id}
Log ("MCP PLACE ok: order {0} status {1} msg {2}" -f ([string]$pl2.order_id).Substring(0,8), $pl2.status, $pl2.message)

$orders2 = Invoke-RestMethod -Method Get -Uri "$proxy/orders" -Headers $h
Log ("history after MCP place: {0} order(s)" -f $orders2.Count)
foreach ($o in $orders2) { Log ("  order {0} {1} eta {2} total {3}" -f ([string]$o.id).Substring(0,8), $o.status, $o.estimated_delivery_minutes, $o.total) }
Log "PLACE FIX TEST DONE"
