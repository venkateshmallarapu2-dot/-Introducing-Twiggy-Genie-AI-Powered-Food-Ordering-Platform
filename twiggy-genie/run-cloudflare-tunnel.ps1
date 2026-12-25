$cloudflared = "C:\Users\venka\AppData\Local\Temp\cloudflared.exe"
& $cloudflared tunnel --url http://localhost:3000 2>&1 | Tee-Object -FilePath "c:\Users\venka\Downloads\project A\twiggy-genie\cf-tunnel.log"
