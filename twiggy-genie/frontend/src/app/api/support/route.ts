import { NextRequest, NextResponse } from 'next/server';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY ?? '';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];

const SUPPORT_PROMPT = `You are the Twiggy Genie customer support assistant.
Scope: order issues, payment & refund questions, missing or incorrect food complaints, cancellation and delivery problems, FAQ help.
Rules:
- If the user mentions a specific order issue, advise checking "My Orders > Track" for live status first.
- Never invent order data, refund statuses, phone numbers, or policy you have not been given.
- Payments on this platform are simulated (mock) during the build phase; refunds are simulated too — say this plainly if asked.
- Keep answers short (2-5 sentences), friendly, and in the user's language.
- If a ticket should be filed, tell the user to use the "Contact support / raise a ticket" form on the Help page, including their order ID.
- Decline anything unrelated to Twiggy Genie food ordering politely.`;

export async function POST(req: NextRequest) {
  try {
    const { messages } = await req.json() as {
      messages: Array<{ role: string; content: string }>;
    };
    if (!GEMINI_API_KEY) {
      return NextResponse.json({ error: 'Support chat is not configured (missing AI key)' }, { status: 500 });
    }

    const contents = (messages ?? []).slice(-12).map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const payload = {
      systemInstruction: { parts: [{ text: SUPPORT_PROMPT }] },
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: 512 },
    };

    // Try each model with up to 3 retries + exponential back-off
    let lastErr = '';
    for (const model of GEMINI_MODELS) {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await new Promise(r => setTimeout(r, 800 * attempt));
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
        );
        if (resp.ok) {
          const data = await resp.json();
          const text = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') ?? '';
          return NextResponse.json({ reply: text });
        }
        let msg = '';
        try { msg = ((await resp.json())?.error?.message ?? ''); } catch {}
        lastErr = msg || `HTTP ${resp.status}`;
        // 404 = model not found for this key → try next model immediately
        if (resp.status === 404 || msg.includes('not found') || msg.includes('no longer available')) break;
        // 503/429 = busy → retry
        if (resp.status !== 503 && resp.status !== 429 && !msg.toLowerCase().includes('demand')) break;
      }
    }

    throw new Error(lastErr || 'AI unavailable');
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? 'Support chat failed' }, { status: 500 });
  }
}
