import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const DAILY_LIMIT = 120;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ code: "method" }, 405);
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ code: "no_key", message: "A chave de IA ainda não foi configurada." }, 503);

  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ code: "auth" }, 401);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: n, error } = await admin.rpc("eco_ai_bump", { p_user: user.id, p_limit: DAILY_LIMIT });
  if (error) return json({ code: "usage" }, 500);
  if ((n as number) > DAILY_LIMIT) return json({ code: "rate_limited", message: "Limite diário de IA atingido. Volte amanhã." }, 429);

  let body: { messages?: { role: string; content: string }[]; images?: { type: string; data: string }[]; tier?: string };
  try { body = await req.json(); } catch { return json({ code: "bad_request" }, 400); }
  const msgs = (body.messages ?? []).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string").slice(-24);
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return json({ code: "bad_request" }, 400);
  const imgs = (body.images ?? []).slice(0, 8).filter((i) => /^image\/(jpeg|png|gif|webp)$/.test(i.type) && typeof i.data === "string");

  // deno-lint-ignore no-explicit-any
  const messages: any[] = msgs.map((m) => ({ role: m.role, content: m.content.slice(0, 60000) }));
  if (imgs.length) {
    const last = messages[messages.length - 1];
    last.content = [
      ...imgs.map((i) => ({ type: "image", source: { type: "base64", media_type: i.type, data: i.data } })),
      { type: "text", text: last.content },
    ];
  }

  const client = new Anthropic({ apiKey: key });
  try {
    const r = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: body.tier === "quick" ? 2000 : 8000,
      output_config: { effort: body.tier === "quick" ? "low" : "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages,
    // deno-lint-ignore no-explicit-any
    } as any);
    if (r.stop_reason === "refusal") return json({ code: "refusal", message: "A IA não quis responder a isso." }, 422);
    // deno-lint-ignore no-explicit-any
    const text = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    return json({ text });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ code: "rate_limited", message: "IA ocupada. Tente em instantes." }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ code: "no_key", message: "A chave de IA é inválida." }, 503);
    if (e instanceof Anthropic.APIError) return json({ code: "api", message: "Erro na IA (" + e.status + ")." }, 502);
    return json({ code: "api", message: "Erro na IA." }, 502);
  }
});
