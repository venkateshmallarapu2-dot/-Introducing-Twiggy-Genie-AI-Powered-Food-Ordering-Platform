const lt = require('C:\\Users\\venka\\AppData\\Roaming\\npm\\node_modules\\localtunnel');
const fs = require('fs');

(async () => {
  try {
    const tunnel = await lt({ port: 3000, subdomain: 'twiggy-genie-app' });
    const url = tunnel.url;
    fs.writeFileSync('tunnel-url.txt', url);
    process.stdout.write('TUNNEL_URL: ' + url + '\n');
    process.stdout.write('Your Twiggy Genie app is live!\n');
    // Keep alive
    tunnel.on('close', () => { process.stdout.write('Tunnel closed\n'); });
    tunnel.on('error', (err) => { process.stdout.write('Tunnel error: ' + err.message + '\n'); });
  } catch(e) {
    fs.writeFileSync('tunnel-url.txt', 'ERROR: ' + e.message);
    process.stdout.write('ERROR: ' + e.message + '\n');
    process.exit(1);
  }
})();
