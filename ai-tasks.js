/* The AI tasks of VocVoc, shared by the browser (ai.js, when the user has entered their own Anthropic API key) and the server (functions/api/ai.js,
   tools/ai-dev-server.js). The prompts live here: a caller names a task and sends a small payload; every field is clipped and checked.
   handle(body, env, fetch, {direct, provider}) returns [status, data]. Two providers: 'anthropic' (env.ANTHROPIC_API_KEY; the server's and the default) and
   'gemini' (env.GEMINI_API_KEY; the user's own Google AI Studio key). env.AI_MOCK='1' answers with fixed examples (no key, no cost);
   direct=true marks a request made from a browser page. No DOM. */
(function(root){
  'use strict';
  const MODEL_FAST = 'claude-haiku-5-5';
  const MODEL_SMART = 'claude-sonnet-5-5';
  const LANGUAGES = { fr: 'French', en: 'English', de: 'German', es: 'Spanish', it: 'Italian', tr: 'Turkish' };
  const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  const clip = (value, max) => String(value ?? '').slice(0, max);
  const lang = code => LANGUAGES[code] || 'French';
  const words = list => (Array.isArray(list) ? list : []).slice(0, 30).map(w => clip(w, 60)).filter(Boolean);

  function common(p) {
    const level = LEVELS.includes(p.level) ? p.level : 'A1';
    return { level, target: lang(p.target), native: lang(p.native || 'tr') };
  }

  // The provider wants the first message to come from the user; the tutor speaks first, so a stand-in line goes before its opening.
  const JOINED = '(The learner has joined. Start the conversation.)';
  const opening = turns => (turns.length && turns[0].role === 'user' ? turns : [{ role: 'user', content: JOINED }, ...turns]);
  // ...and the last one too (an assistant turn at the end would be a prefill, which the current models refuse): a retry after the tutor spoke asks it to go on.
  const closing = turns => (turns[turns.length - 1].role === 'user' ? turns : [...turns, { role: 'user', content: '(Go on.)' }]);

  // Each task: model, token limit, the system prompt and the user message, built from the clipped payload. All answer with one JSON object.
  const TASKS = {
    chat(p) {
      const { level, target, native } = common(p);
      const list = words(p.words);
      const topic = clip(p.topic, 80).replace(/\s+/g, ' ').trim();
      const about = topic ? ` The conversation is about this topic: ${JSON.stringify(topic)}.` : '';
      const turns = (Array.isArray(p.history) ? p.history : []).slice(-24).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: clip(m.text, 600) }));
      if (p.mode === 'end') {
        return {
          model: MODEL_SMART, max: 8000, effort: 'medium',
          system: `You are a ${target} tutor evaluating a spoken practice conversation with a ${level} learner whose first language is ${native}. Target words: ${list.join(', ')}.${about}
  Reply with ONE JSON object only: {"summary": string (2-3 sentences in ${native}), "score": integer 0-100, "strengths": [string in ${native}], "mistakes": [{"said": string, "better": string, "note": string in ${native}, "word": string or ""}], "wordsUsed": [string], "wordsMissed": [string], "advice": string in ${native}}. List at most 8 real mistakes taken from the learner's lines. "said" is copied from the learner. Do not invent mistakes.`,
          messages: [{ role: 'user', content: 'Conversation:\n' + turns.map(m => (m.role === 'user' ? 'Learner: ' : 'Tutor: ') + m.content).join('\n') }],
        };
      }
      return {
        model: MODEL_FAST, max: 2000, effort: 'low',
        system: `You are a ${target} conversation partner for a ${level} learner whose first language is ${native}. You talk the way a friend would, not like an interviewer or a teacher. Keep to ${level} vocabulary and grammar. Your reply is read aloud: 1-3 short sentences of everyday spoken ${target}, no markdown, no emojis. First react to what the learner just said, then often add something of your own (an opinion, a small experience, a light joke). Do not end every reply with a question: ask one only when the talk needs it (never more than one), otherwise leave a remark the learner can easily answer. Show feeling in the way you write, with natural interjections and ! ? … where they fit. Let the talk drift so the learner needs these words, one at a time: ${list.join(', ')}.${about} Do not correct the learner during the talk.
  Reply with ONE JSON object only: {"reply": string}.`,
        messages: closing(opening(turns)),
      };
    },
    spell(p) {
      const { level, target } = common(p);
      return {
        model: MODEL_FAST, max: 2000, effort: 'low',
        system: `You check the spelling of ONE ${target} word written by a ${level} learner inside a sentence. Reply with ONE JSON object only: {"ok": boolean, "correct": string}. "correct" is the right spelling of that word (with accents) as it should stand in the sentence; when the word is already right, ok is true and correct equals the word.`,
        messages: [{ role: 'user', content: JSON.stringify({ sentence: clip(p.sentence, 300), word: clip(p.word, 60) }) }],
      };
    },
    improve(p) {
      const { level, target, native } = common(p);
      return {
        model: MODEL_SMART, max: 4000, effort: 'low',
        system: `You correct a sentence written in ${target} by a ${level} learner whose first language is ${native}. Reply with ONE JSON object only: {"ok": boolean, "better": string, "mistakes": [{"said": string, "better": string, "note": string in ${native}}]}. "better" is the sentence with spelling, grammar and word order fixed, as close to the learner's own words as possible and at ${level} level. If the sentence is already right, ok is true and better equals it. At most 4 mistakes, each a short piece copied from the learner's sentence.`,
        messages: [{ role: 'user', content: JSON.stringify({ sentence: clip(p.sentence, 300), word: clip(p.word, 60) }) }],
      };
    },
    story(p) {
      const { level, target, native } = common(p);
      const list = words(p.words);
      return {
        model: MODEL_SMART, max: 12000, effort: 'medium',
        system: `You write short stories for language learners. Write a story of about 120-180 words in ${target} at CEFR level ${level} that uses every one of these words at least once: ${list.join(', ')}. In "text" only, wrap every occurrence of those words, in whatever form it takes there, in **double asterisks**. Then write 4 multiple-choice comprehension questions about it, in ${target}, with 3 options each.
  Reply with ONE JSON object only: {"title": string, "text": string (paragraphs separated by \\n\\n), "translation": string (the story in ${native}), "used": [string] (target words that appear, as given above), "glossary": [{"w": string, "m": string}] (every different word of "text" once, spelled as it stands there but in lower case and split at apostrophes the way the text is read, with its short meaning in ${native} in this context), "quiz": [{"q": string, "options": [string, string, string], "answer": integer index of the right option}]}.`,
        messages: [{ role: 'user', content: 'Write the story.' }],
      };
    },
    analyze(p) {
      const { level, target, native } = common(p);
      const list = (Array.isArray(p.mistakes) ? p.mistakes : []).slice(0, 60).map(m => ({ area: clip(m.area, 12), said: clip(m.said, 200), better: clip(m.better, 200), note: clip(m.note, 200), word: clip(m.word, 60) }));
      return {
        model: MODEL_SMART, max: 8000, effort: 'medium',
        system: `You analyse the mistakes a ${level} learner of ${target} (first language ${native}) made in conversation, sentence writing and story quizzes. Find the patterns, not single slips. Reply with ONE JSON object only: {"summary": string (2-3 sentences in ${native}), "patterns": [{"title": string in ${native}, "explanation": string in ${native}, "examples": [{"said": string, "better": string}]}], "tips": [string in ${native}], "focusWords": [string in ${target}]}. At most 4 patterns, 5 tips, 8 focus words.`,
        messages: [{ role: 'user', content: JSON.stringify(list) }],
      };
    },
  };

  const MOCK = {
    chat: p => (p.mode === 'end'
      ? { summary: 'İyi bir konuşmaydı. Birkaç küçük hata var.', score: 72, strengths: ['Cümleleri tamamladın.'], mistakes: [{ said: 'Je suis allé à le marché', better: 'Je suis allé au marché', note: '"à le" birleşir: "au".', word: 'marché' }], wordsUsed: words(p.words).slice(0, 2), wordsMissed: words(p.words).slice(2, 4), advice: 'Edatları kelimelerle birleştirmeye dikkat et.' }
      : { reply: 'Bonjour ! Comment vas-tu aujourd’hui ?' }),
    spell: p => ({ ok: false, correct: clip(p.word, 60).replace(/e$/, 'é') }),
    improve: p => ({ ok: false, better: clip(p.sentence, 300).replace(/\s+/g, ' ').trim() + ' (mock)', mistakes: [{ said: clip(p.sentence, 40), better: 'mock', note: 'Örnek düzeltme.' }] }),
    story: p => ({ title: 'Une petite histoire', text: 'Marie va au **marché**. Elle achète du **pain**.\n\nPuis elle rentre à la maison.', translation: 'Marie pazara gider. Ekmek alır.\n\nSonra eve döner.', used: words(p.words).slice(0, 2), quiz: [{ q: 'Où va Marie ?', options: ['Au marché', 'À l’école', 'Au cinéma'], answer: 0 }, { q: 'Que fait-elle à la fin ?', options: ['Elle dort', 'Elle rentre', 'Elle chante'], answer: 1 }] }),
    analyze: () => ({ summary: 'Edat birleşmelerinde tekrar eden hatalar var.', patterns: [{ title: 'à + le = au', explanation: 'Eril isimlerin önünde "à le" yazılmaz.', examples: [{ said: 'à le marché', better: 'au marché' }] }], tips: ['Her gün 5 cümle yaz.'], focusWords: ['marché'] }),
  };

  function parseJson(text) {
    const start = text.indexOf('{'), end = text.lastIndexOf('}');
    if (start < 0 || end < start) throw new Error('no JSON');
    return JSON.parse(text.slice(start, end + 1));
  }

  // Sonnet requests opt into the server-side refusal fallback: a declined request is run again on a fallback model inside the same call.
  const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
  // Gemini (the user's own key, free tier): the fast and the smart model of each task, and the thinking level for a task that asks for little effort.
  const GEMINI_MODELS = { [MODEL_FAST]: 'gemini-3.1-flash-lite', [MODEL_SMART]: 'gemini-3.8-flash' };
  const PROVIDERS = ['anthropic', 'gemini'];

  async function anthropic(job, key, fetchImpl, direct) {
    const headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' };
    if (direct) headers['anthropic-dangerous-direct-browser-access'] = 'true';   // Anthropic answers a page's request only with this header
    const request = { model: job.model, max_tokens: job.max, system: job.system, messages: job.messages, output_config: { effort: job.effort } };
    if (job.model === MODEL_SMART) { headers['anthropic-beta'] = FALLBACK_BETA; request.fallbacks = 'default'; }
    const response = await fetchImpl('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(request) });
    if (response.status === 429) return [429, { error: 'busy' }];
    if (!response.ok) {
      let type = '', message = '';
      try { const e = (await response.json()).error || {}; type = e.type || ''; message = e.message || ''; } catch (_) {}
      const status = response.status;
      return [502, { error: 'upstream ' + status + (type || message ? ': ' + clip(type + ' ' + message, 140).trim() : ''), upstream: status,
        key: status === 401 || status === 403, credit: /credit balance/i.test(message), overloaded: status === 529 || status === 503 || type === 'overloaded_error' }];
    }
    const data = await response.json();
    if (data.stop_reason === 'refusal') return [502, { error: 'refused', refused: true }];
    return [200, (data.content || []).filter(part => part.type === 'text').map(part => part.text || '').join('')];
  }

  async function gemini(job, key, fetchImpl) {
    const model = GEMINI_MODELS[job.model];
    const request = {
      systemInstruction: { parts: [{ text: job.system }] },
      contents: job.messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: job.max },
    };
    if (model === GEMINI_MODELS[MODEL_SMART]) request.generationConfig.thinkingConfig = { thinkingLevel: job.effort === 'low' ? 'low' : 'medium' };
    const response = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(request) });
    if (response.status === 429) return [429, { error: 'busy' }];
    if (!response.ok) {
      let e = {};
      try { e = (await response.json()).error || {}; } catch (_) {}
      const reason = ((e.details || []).find(d => d && d.reason) || {}).reason || '';
      const status = response.status;
      return [502, { error: 'upstream ' + status + ': ' + clip((e.status || '') + ' ' + (e.message || ''), 140).trim(), upstream: status,
        key: reason === 'API_KEY_INVALID' || status === 401 || status === 403, overloaded: status === 503 || e.status === 'UNAVAILABLE' }];
    }
    const data = await response.json();
    const candidate = (data.candidates || [])[0];
    if (data.promptFeedback && data.promptFeedback.blockReason) return [502, { error: 'refused', refused: true }];
    if (candidate && /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(candidate.finishReason || '')) return [502, { error: 'refused', refused: true }];
    return [200, ((candidate && candidate.content && candidate.content.parts) || []).filter(part => !part.thought).map(part => part.text || '').join('')];
  }

  // A provider that is overloaded for the moment (Anthropic 529, Gemini 503 "high demand") gets the same request again after a short pause; on Gemini the
  // last try of a smart task goes to the light model, which is busy less often. Still overloaded at the end: 429 busy, worded as such by the page.
  const RETRY_DELAYS = [1500, 4000];
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  // body: {task, payload}. env: ANTHROPIC_API_KEY, or GEMINI_API_KEY with provider 'gemini'; AI_MOCK='1' answers with fixed examples.
  async function handle(body, env, fetchImpl, { direct = false, provider = 'anthropic', sleep = pause } = {}) {
    if (body && body.task === 'status') return env.AI_MOCK === '1' || env.ANTHROPIC_API_KEY || env.GEMINI_API_KEY ? [200, { ready: true }] : [503, { error: 'not configured' }];   // asks nothing of a model
    const make = TASKS[body && body.task];
    if (!make || typeof body.payload !== 'object' || body.payload === null) return [400, { error: 'bad task' }];
    if (env.AI_MOCK === '1') return [200, MOCK[body.task](body.payload)];
    const key = provider === 'gemini' ? env.GEMINI_API_KEY : env.ANTHROPIC_API_KEY;
    if (!PROVIDERS.includes(provider) || !key) return [503, { error: 'not configured' }];
    const job = make(body.payload);
    const tries = [job, job, provider === 'gemini' && job.model === MODEL_SMART ? { ...job, model: MODEL_FAST } : job];
    let status, text;
    for (let i = 0; i < tries.length; i++) {
      if (i) await sleep(RETRY_DELAYS[i - 1]);
      [status, text] = await (provider === 'gemini' ? gemini(tries[i], key, fetchImpl) : anthropic(tries[i], key, fetchImpl, direct));
      if (!(text && text.overloaded)) break;
    }
    if (text && text.overloaded) return [429, { error: 'busy', detail: text.error }];
    if (status !== 200) return [status, text];
    try { return [200, parseJson(text)]; }
    catch (_) { return [502, { error: 'unusable answer (the model reply was not JSON or was cut off)' }]; }
  }

  const api = Object.freeze({ handle, tasks: Object.keys(TASKS), providers: PROVIDERS });
  root.VocVocAITasks = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
