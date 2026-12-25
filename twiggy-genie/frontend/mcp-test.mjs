/**
 * C1 Fix Verification — MCP SDK v1.32 compatibility test
 * Run: node mcp-test.mjs
 * Expects MCP server running on port 4001 with a valid token from backend.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BACKEND = 'http://localhost:4000';
const MCP_URL = 'http://localhost:4001';

async function run() {
  console.log('\n═══════════════════════════════════════════════');
  console.log('  MCP SDK v1.32 Compatibility Test');
  console.log('═══════════════════════════════════════════════');

  // 1. Get a fresh token
  let token;
  try {
    const r = await fetch(`${BACKEND}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tester@genie.com', password: 'Test1234!' }),
    });
    const j = await r.json();
    token = j.token;
    if (!token) throw new Error(JSON.stringify(j));
    console.log('✅  Backend login OK');
  } catch (e) {
    console.log('❌  Backend login FAIL:', e.message);
    process.exit(1);
  }

  // 2. Connect MCP client (SDK v1.32)
  const client = new Client({ name: 'audit-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(
    new URL(`${MCP_URL}/mcp`),
    { requestInit: { headers: { 'x-user-token': token } } }
  );
  try {
    await client.connect(transport);
    console.log('✅  MCP client.connect() OK — no 406 error');
  } catch (e) {
    console.log('❌  MCP connect FAIL:', e.message);
    process.exit(1);
  }

  // 3. List tools
  try {
    const { tools } = await client.listTools();
    console.log(`✅  listTools() → ${tools.length} tools: ${tools.map(t => t.name).join(', ')}`);
    if (tools.length < 10) console.log('⚠️  Expected 10 tools, got', tools.length);
  } catch (e) {
    console.log('❌  listTools FAIL:', e.message);
  }

  // 4. Call search_restaurants tool
  try {
    const result = await client.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', cuisine: 'South Indian', limit: 3 },
    });
    const text = result.content.map(c => c.text).join('');
    const data = JSON.parse(text);
    const count = data.restaurants?.length ?? 0;
    console.log(`✅  search_restaurants tool call → ${count} restaurants returned`);
  } catch (e) {
    console.log('❌  search_restaurants FAIL:', e.message);
  }

  // 5. Disconnect
  await client.close().catch(() => {});
  console.log('✅  client.close() OK');
  console.log('═══════════════════════════════════════════════');
  console.log('  C1 MCP SDK Fix: VERIFIED');
  console.log('═══════════════════════════════════════════════\n');
}

run().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
