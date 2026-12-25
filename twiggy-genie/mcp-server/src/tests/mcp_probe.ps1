$ErrorActionPreference = 'Stop'
$M = 'http://localhost:4001/mcp'
$B = 'http://localhost:4000/api/v1'
$tmp = Join-Path $env:TEMP 'mcp_probe'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$initPath = Join-Path $tmp 'init.json'
'{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"probe","version":"1.0"}}}' | Set-Content -Encoding ASCII $initPath

$health = & curl.exe -s --max-time 10 http://localhost:4001/health
Write-Output ("HEALTH " + $health)

# 1) bad token must be rejected at session creation
$badCode = & curl.exe -s -o (Join-Path $tmp 'bad.json') -w '%{http_code}' -X POST $M -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'x-user-token: not-a-real-jwt' --data "@$initPath" --max-time 20
$badBody = Get-Content (Join-Path $tmp 'bad.json') -Raw
Write-Output ("BAD_TOKEN_STATUS " + $badCode + " BODY " + $badBody)

# 2) fresh user + valid initialize
$suffix = [DateTimeOffset]::Now.ToUnixTimeMilliseconds().ToString()
$email = 'mcp_probe_' + $suffix + '@twiggy.test'
$regBody = @{ email = $email; password = 'ProbePass1234!'; name = 'MCP Probe'; city = 'Bengaluru'; diet = 'nonveg'; allergens = @() } | ConvertTo-Json
$reg = Invoke-RestMethod -Method Post -Uri "$B/auth/register" -ContentType 'application/json' -Body $regBody
$tok = $reg.token

$hdr = Join-Path $tmp 'init.headers'
$body = Join-Path $tmp 'init.body'
$goodCode = & curl.exe -s -D $hdr -o $body -w '%{http_code}' -X POST $M -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H "x-user-token: $tok" --data "@$initPath" --max-time 30
$goodBodyText = Get-Content $body -Raw
Write-Output ("INIT_STATUS " + $goodCode)
Write-Output ("INIT_HAS_SERVER_INFO " + ($goodBodyText -match 'twiggy-genie-mcp'))

$sid = $null
foreach ($line in (Get-Content $hdr)) {
  if ($line -match '^mcp-session-id:\s*(.+)$') { $sid = $Matches[1].Trim() }
}
Write-Output ("SESSION_ID_PRESENT " + [bool]$sid)
if (-not $sid) { Write-Output 'PROBE_ABORT no session id'; exit 1 }

$notePath = Join-Path $tmp 'note.json'
'{"jsonrpc":"2.0","method":"notifications/initialized"}' | Set-Content -Encoding ASCII $notePath
$null = & curl.exe -s -o (Join-Path $tmp 'note.out') -w '%{http_code}' -X POST $M -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'mcp-session-id: ' + $sid -H "x-user-token: $tok" --data "@$notePath" --max-time 20

$listPath = Join-Path $tmp 'list.json'
'{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | Set-Content -Encoding ASCII $listPath
$listCode = & curl.exe -s -o (Join-Path $tmp 'list.out') -w '%{http_code}' -X POST $M -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H "mcp-session-id: $sid" -H "x-user-token: $tok" --data "@$listPath" --max-time 30
$listText = Get-Content (Join-Path $tmp 'list.out') -Raw
Write-Output ("TOOLS_LIST_STATUS " + $listCode)

$toolNames = @('search_restaurants','get_menu','add_to_cart','view_cart','update_cart','clear_cart','preview_order','place_order','track_order','cancel_order')
foreach ($n in $toolNames) { Write-Output ("TOOL_PRESENT " + $n + " " + ($listText -match ('"' + $n + '"'))) }
Write-Output ("PLACE_ORDER_HAS_HIGH_VALUE_FLAG " + ($listText -match 'confirmed_high_value'))
