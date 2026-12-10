/* The AI service of VocVoc as a Cloudflare Pages Function: POST /api/ai on the same origin as the page. The key is the secret ANTHROPIC_API_KEY of
   the project and never reaches the browser. The tasks and prompts are in ai-tasks.js (shared with the page, which uses them with the user's own key).
   Set AI_MOCK=1 to answer with fixed examples. */
import '../../ai-tasks.js';

const MAX_BODY = 24000;

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return new Response('{"error":"origin"}', { status: 403 });   // only this site's pages
  const text = await request.text();
  if (text.length > MAX_BODY) return new Response('{"error":"too large"}', { status: 413 });
  let body;
  try { body = JSON.parse(text); } catch (_) { return new Response('{"error":"bad json"}', { status: 400 }); }
  const [status, data] = await globalThis.VocVocAITasks.handle(body, env, fetch);
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
