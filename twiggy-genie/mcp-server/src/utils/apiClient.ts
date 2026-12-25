import dotenv from 'dotenv';
dotenv.config();

const BASE = process.env.BACKEND_URL ?? 'http://localhost:4000';

export async function apiCall<T = any>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  token: string,
  body?: object
): Promise<{ ok: boolean; status: number; data: T }> {
  const url = `${BASE}/api/v1${path}`;
  const opts: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };

  const res = await fetch(url, opts);
  let data: any;
  try { data = await res.json(); } catch { data = {}; }
  return { ok: res.ok, status: res.status, data };
}
