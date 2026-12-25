const lt = require('C:\\Users\\venka\\AppData\\Roaming\\npm\\node_modules\\localtunnel');
(async () => {
  const tunnel = await lt({ port: 3000, subdomain: 'twiggy-genie-app' });
  console.log('TUNNEL_URL=' + tunnel.url);
  setTimeout(() => process.exit(0), 3000);
})().catch(e => { console.error('ERROR: ' + e.message); process.exit(1); });
