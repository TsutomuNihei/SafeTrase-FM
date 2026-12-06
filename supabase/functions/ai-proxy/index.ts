// SafeTrase FM ai-proxy: keeps paid AI keys on the server.
// Routes: POST /ai-proxy/tts  {model, voice, input, instructions}   -> audio/mpeg
//         POST /ai-proxy/stt  multipart form (file, model)            -> {text}
//         POST /ai-proxy/llm  {system, user}                          -> {text}
// Secrets (Supabase > Edge Functions > Secrets): ELEVENLABS_API_KEY (+ ELEVENLABS_VOICE_ID), OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY (any).
// Optional: DAILY_LIMIT (default 30 calls per user per day).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const route = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Please sign in" }, 401);

  // per-user daily limit so nobody can drain the key
  const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const day = new Date().toISOString().slice(0, 10);
  const limit = Number(Deno.env.get("DAILY_LIMIT") ?? "30");
  const { data: row } = await admin.from("ai_usage").select("calls").eq("user_id", user.id).eq("day", day).maybeSingle();
  const calls = row?.calls ?? 0;
  if (calls >= limit) return json({ error: "Daily limit reached" }, 429);
  await admin.from("ai_usage").upsert({ user_id: user.id, day, calls: calls + 1 });

  const OPENAI = Deno.env.get("OPENAI_API_KEY");
  const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY");
  const GEMINI = Deno.env.get("GEMINI_API_KEY");
  try {
    if (route === "tts") {
      const b = await req.json();
      const ELEVEN = Deno.env.get("ELEVENLABS_API_KEY");
      if (b.provider === "elevenlabs") {
        if (!ELEVEN) return json({ error: "No ELEVENLABS_API_KEY secret" }, 501);
        const voice = b.voice || Deno.env.get("ELEVENLABS_VOICE_ID");
        if (!voice) return json({ error: "No voice id" }, 400);
        const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
          method: "POST",
          headers: { "xi-api-key": ELEVEN, "Content-Type": "application/json", Accept: "audio/mpeg" },
          body: JSON.stringify({ text: String(b.input ?? "").slice(0, 2000), model_id: b.model ?? "eleven_multilingual_v2", voice_settings: b.voice_settings }),
        });
        if (!r.ok) return json({ error: await r.text() }, r.status);
        return new Response(r.body, { headers: { ...cors, "Content-Type": "audio/mpeg" } });
      }
      if (!OPENAI) return json({ error: "No OPENAI_API_KEY secret" }, 501);
      const r = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${OPENAI}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: b.model ?? "gpt-4o-mini-tts", voice: b.voice ?? "coral", input: String(b.input ?? "").slice(0, 2000), instructions: b.instructions, response_format: "mp3" }),
      });
      if (!r.ok) return json({ error: await r.text() }, r.status);
      return new Response(r.body, { headers: { ...cors, "Content-Type": "audio/mpeg" } });
    }
    if (route === "stt") {
      if (!OPENAI) return json({ error: "No OPENAI_API_KEY secret" }, 501);
      const form = await req.formData();
      const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${OPENAI}` }, body: form });
      return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
    }
    if (route === "llm") {
      const { system, user: prompt } = await req.json();
      const msg = String(prompt ?? "").slice(0, 6000);
      if (ANTHROPIC) {
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({ model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-haiku-4-5", max_tokens: 900, system, messages: [{ role: "user", content: msg + "\n\nReply with JSON only." }] }),
        });
        const j = await r.json();
        return json({ text: (j.content ?? []).map((c: { text?: string }) => c.text ?? "").join("") }, r.ok ? 200 : r.status);
      }
      if (OPENAI) {
        const r = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${OPENAI}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini", response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: msg + "\n\nReply with a JSON object only." }] }),
        });
        const j = await r.json();
        return json({ text: j.choices?.[0]?.message?.content ?? "" }, r.ok ? 200 : r.status);
      }
      if (GEMINI) {
        const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash";
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: msg }] }], generationConfig: { responseMimeType: "application/json" } }),
        });
        const j = await r.json();
        return json({ text: j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "" }, r.ok ? 200 : r.status);
      }
      return json({ error: "No AI key secret set" }, 501);
    }
    return json({ error: "Unknown route" }, 404);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
