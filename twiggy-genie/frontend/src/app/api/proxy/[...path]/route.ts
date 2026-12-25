import { NextRequest, NextResponse } from 'next/server';

// Server-side only — not exposed to browser
const BACKEND = process.env.BACKEND_INTERNAL_URL ?? 'http://localhost:4000';

async function proxy(req: NextRequest, { params }: { params: { path: string[] } }, method: string) {
  const pathStr = params.path.join('/');
  const search = req.nextUrl.search;
  const url = `${BACKEND}/api/v1/${pathStr}${search}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const auth = req.headers.get('authorization');
  if (auth) headers['Authorization'] = auth;

  // SSE pass-through for /orders/:id/track
  if (pathStr.endsWith('/track')) {
    try {
      const upstream = await fetch(url, { method: 'GET', headers });
      return new NextResponse(upstream.body, {
        status: upstream.status,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    } catch (err: any) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
  }

  let body: string | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    try { body = await req.text(); } catch { /* empty body */ }
  }

  try {
    const res = await fetch(url, {
      method,
      headers,
      ...(body ? { body } : {}),
      // 15 second timeout
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.text();
    return new NextResponse(data, {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    console.error(`[proxy] ${method} ${url} → ${err.message}`);
    return NextResponse.json({ error: err.message ?? 'Backend unreachable' }, { status: 502 });
  }
}

export async function GET(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxy(req, ctx, 'GET');
}
export async function POST(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxy(req, ctx, 'POST');
}
export async function PUT(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxy(req, ctx, 'PUT');
}
export async function DELETE(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxy(req, ctx, 'DELETE');
}
