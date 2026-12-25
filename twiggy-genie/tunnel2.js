process.chdir('C:\\Users\\venka\\Downloads\\project A\\twiggy-genie');
const lt = require('C:\\Users\\venka\\AppData\\Roaming\\npm\\node_modules\\localtunnel');
const fs = require('fs');
(async () => {
  const tunnel = await lt({ port: 3000 });
  fs.writeFileSync('tunnel-url.txt', tunnel.url);
  console.log(tunnel.url);
  tunnel.on('error', () => {});
})().catch(e => { fs.writeFileSync('tunnel-url.txt','ERROR:'+e.message); });
