// Yo Banana "Ask AI": answers a spoken question with Claude, with live web search.
//
// Deployed to the Travel One Supabase project (it already holds ANTHROPIC_API_KEY as a secret),
// so the key never ships inside the app. Only signed-in Travel One accounts listed in
// YB_ASK_USERS (or the owner's id below) may call it, so nobody else can spend the key.
import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const OWNER = "74c07c96-f3dc-4d0b-9aa6-3a597c5a5805";
const allowed = new Set([OWNER, ...(Deno.env.get("YB_ASK_USERS") ?? "").split(",").map((s) => s.trim()).filter(Boolean)]);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const LANG_NAME: Record<string, string> = { en: "English", fr: "French", es: "Spanish", pt: "Brazilian Portuguese" };

const SYSTEM = `You are Yo Banana, a voice assistant shown on AR glasses. The user asked out loud, often while walking.
Answer in a few short lines that can be read at a glance: at most 70 words, plain text, no markdown, no headings, no links.
For a list, use up to 3 numbered lines like "1. Name - one short detail".
Use web search for anything current or local (places, opening hours, news, weather, prices, sports). Prefer places close to the user's position.
If the question was cut off or unclear, give your best short answer and say what you assumed.`;

type Turn = { q: string; a: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // Who is asking: the Travel One session the app sends.
  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return json({ error: "signed-out" }, 401);
  if (!allowed.has(u.user.id)) return json({ error: "not-allowed" }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad-json" }, 400); }
  const question = String(body?.question ?? "").trim().slice(0, 1000);
  if (!question) return json({ error: "empty" }, 400);
  const lang = LANG_NAME[body?.lang] ? body.lang : "en";
  const history: Turn[] = Array.isArray(body?.history) ? body.history.slice(-3) : [];
  const where = body?.where ?? {};
  const lat = Number(where.lat), lon = Number(where.lon);

  const context = [
    `Reply in ${LANG_NAME[lang]}.`,
    `Local time: ${String(body?.localTime ?? new Date().toISOString()).slice(0, 60)}${where.timezone ? ` (${String(where.timezone).slice(0, 40)})` : ""}.`,
    Number.isFinite(lat) && Number.isFinite(lon)
      ? `User position: ${lat.toFixed(4)}, ${lon.toFixed(4)}${where.city ? `, ${String(where.city).slice(0, 60)}` : ""}${where.region ? `, ${String(where.region).slice(0, 60)}` : ""}${where.country ? `, ${String(where.country).slice(0, 4)}` : ""}.`
      : "User position: unknown.",
  ].join("\n");

  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const t of history) {
    if (typeof t?.q === "string" && typeof t?.a === "string" && t.q && t.a) {
      messages.push({ role: "user", content: t.q.slice(0, 1000) }, { role: "assistant", content: t.a.slice(0, 2000) });
    }
  }
  messages.push({ role: "user", content: question });

  const searchTool: any = { type: "web_search_20260209", name: "web_search", max_uses: 3 };
  if (where.city || where.country) {
    searchTool.user_location = {
      type: "approximate",
      ...(where.city ? { city: String(where.city).slice(0, 60) } : {}),
      ...(where.region ? { region: String(where.region).slice(0, 60) } : {}),
      ...(where.country ? { country: String(where.country).slice(0, 2).toUpperCase() } : {}),
      ...(where.timezone ? { timezone: String(where.timezone).slice(0, 40) } : {}),
    };
  }

  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
  try {
    let response: Anthropic.Beta.BetaMessage | null = null;
    const blocks: any[] = []; // every block of every part of the turn
    // A web search turn can pause; send it back so the server carries on (at most 3 times).
    for (let i = 0; i < 4; i++) {
      response = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: SYSTEM }, { type: "text", text: context }],
        tools: [searchTool],
        messages,
      } as any);
      blocks.push(...response.content);
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content });
    }
    if (!response) return json({ error: "no-answer" }, 502);
    if (response.stop_reason === "refusal") return json({ answer: "", refused: true });

    const answer = blocks
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .replace(/\*\*/g, "")
      .trim();
    // Where the answer came from (shown small under it).
    const sources: { title: string; url: string }[] = [];
    for (const b of blocks) {
      if (b.type !== "text" || !Array.isArray(b.citations)) continue;
      for (const c of b.citations) {
        if (c?.url && !sources.some((s) => s.url === c.url)) sources.push({ title: String(c.title ?? c.url).slice(0, 80), url: c.url });
      }
    }
    return json({ answer, sources: sources.slice(0, 3) });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "ai-key" }, 502);
    if (e instanceof Anthropic.RateLimitError) return json({ error: "busy" }, 429);
    if (e instanceof Anthropic.APIError) return json({ error: `ai-${e.status ?? "error"}` }, 502);
    return json({ error: "network" }, 502);
  }
});
