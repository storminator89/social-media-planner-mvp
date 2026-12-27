import {identityReference} from '../workflows/brand-identity.mjs';
import {publicSource, fetchSource} from './web-source.mjs';
import {knowledge, validNotes, BrandError} from './knowledge.mjs';
import {learningSettings} from './post-learning.mjs';
import {boundedJSON, OAuthHttpError} from '../oauth/http-primitives.mjs';
import {contentType, error, json, invalidBrand} from './http-response.mjs';

const unavailable = () =>
  error(503, 'AI_KNOWLEDGE', 'KI-Wissen konnte nicht geladen werden. Bitte erneut versuchen.');
const staleKnowledge = () =>
  error(
    409,
    'AI_CHANGED',
    'Wissen wurde anderswo geändert. Kopiere deine Änderungen und öffne das Wissen erneut.'
  );

async function importSource(request, origin, publicTransport) {
  const payload = await boundedJSON(request, 4096, 5000);
  const source = publicSource(payload?.url);
  if (!source)
    return error(400, 'SOURCE_URL', 'Öffentliche HTTPS-Seite ohne URL-Parameter oder GitHub-Projekt angeben.');
  if (!publicTransport)
    return error(503, 'SOURCE_DISABLED', 'Webimport ist nur auf der gehosteten Takt-Seite verfügbar.');
  try {
    return json(await fetchSource(source, origin, publicTransport));
  } catch (e) {
    if (e.message === 'size') return error(413, 'SOURCE_SIZE', 'Die Quelle ist größer als 1 MB.');
    return error(
      422,
      'SOURCE_READ',
      'Kein öffentlicher Text gefunden. Prüfe die Adresse oder importiere eine Markdown-Datei.'
    );
  }
}

export async function knowledgeRequest({
  operation,
  request,
  env,
  owner,
  url,
  performanceScope,
  brand,
  postId,
  options
}) {
  const read = request.method === 'GET';
  const directory = operation === 'brands';
  try {
    const state = await knowledge(env, owner, url.origin);
    if (!state)
      return error(503, 'AI_KNOWLEDGE_CONFIG', 'Der verschlüsselte Wissensspeicher ist nicht eingerichtet.');
    if (url.protocol !== 'https:') return error(403, 'HTTPS_REQUIRED', 'Bitte Takt über HTTPS öffnen.');
    if (operation === 'learning') {
      if (!brand) return error(400, 'AI_BRAND_REQUIRED', 'Bitte eine Marke auswählen.');
      state.notes(brand);
      if (!read && !contentType.test(request.headers.get('Content-Type') ?? ''))
        return error(415, 'JSON_REQUIRED', 'JSON erforderlich.');
      const body = read ? undefined : await boundedJSON(request, 2048, 5000);
      return await learningSettings(env, performanceScope, brand, body, {json, error});
    }
    if (directory && read)
      return json({...state.summary(), brandId: postId === null ? null : await state.assigned(postId)});
    if (operation === 'palette') {
      if (!brand) return error(400, 'AI_BRAND_REQUIRED', 'Marke auswählen.');
      return json({colors: state.notes(brand).identity?.palette ?? []});
    }
    if (operation === 'examples') return json(await state.examples(brand));
    const notes = state.notes(brand);
    if (read) return json({notes, ...state.summary(), examples: []});
    if (!contentType.test(request.headers.get('Content-Type') ?? ''))
      return error(415, 'JSON_REQUIRED', 'JSON erforderlich.');
    if (directory) {
      const result = await state.change(await boundedJSON(request, 12288, 5000));
      return result ? json(result) : staleKnowledge();
    }

    if (operation === 'import') return await importSource(request, url.origin, options.publicTransport);
    const body = await boundedJSON(request, 512 * 1024, 5000);
    if (!validNotes(body?.notes)) return error(400, 'AI_NOTES', 'Bitte Eingaben und Länge prüfen.');
    // Preserve documents when an already open, older editor saves the base notes.
    if (notes.documents && !body.notes.documents) body.notes.documents = notes.documents;
    const version = body.version === state.version && (await state.save(body.notes, brand));
    return version ? json({version}) : staleKnowledge();
  } catch (cause) {
    if (cause instanceof BrandError) return invalidBrand(cause);
    if (cause instanceof OAuthHttpError) return error(cause.status, cause.code, 'Bitte Eingabe prüfen.');
    return unavailable();
  }
}

// A separate read boundary for inference. A failed selection must never silently
// fall back to another brand, an unrestricted prompt or a stale style example.
export async function generationContext({operation, request, env, owner, url, brand, postId}, body) {
  const speech = operation === 'speech';
  const transcribe = operation === 'transcribe';
  const image = operation === 'image';
  const vision = operation === 'describe';
  let context, voiceTone;
  try {
    const choice = request.headers.get('X-Takt-Knowledge');
    if (body?.kind === 'triage' && (brand !== null || postId !== null || choice !== 'off'))
      return error(400, 'INVALID_AI_INPUT', 'Kommentare ohne zusätzliches Markenwissen prüfen.');
    const styleVersion = request.headers.get('X-Takt-Style-Examples');
    if (styleVersion !== null && (!brand || operation !== 'generate' || body?.kind !== 'style'))
      return error(400, 'AI_BRAND_REQUIRED', 'Marke für den Stilvorschlag auswählen.');
    // Old local, vault-less clients cannot send any stored knowledge. On a
    // site with a vault require either an explicit opt-out or a checked ID.
    if (
      (choice !== null && choice !== 'off') ||
      (choice === 'off' && brand !== null) ||
      (choice === null && brand === null && (postId !== null || env.TAKT_AI_VAULT_KEY))
    )
      return error(400, 'AI_BRAND_REQUIRED', 'Marke oder „Ohne Markenwissen“ auswählen.');
    if (brand !== null) {
      if (url.protocol !== 'https:') return error(403, 'HTTPS_REQUIRED', 'Bitte Takt über HTTPS öffnen.');
      const state = await knowledge(env, owner, url.origin);
      if (!state) return unavailable();
      // Clicked “Stil ableiten”: do not replay a stale client-side excerpt
      // after another tab changes that post, its assignment, or this library.
      if (styleVersion !== null) {
        if (styleVersion !== state.version) return staleKnowledge();
        const current = await state.examples(brand);
        if (!current.examples.length || JSON.stringify(current.examples) !== body.source)
          return error(409, 'AI_EXAMPLES_CHANGED', 'Beiträge geändert. Bitte die Beispiele erneut öffnen.');
      }
      if (speech) voiceTone = identityReference(state.notes(brand).identity)?.tone;
      const mode = vision
        ? 'describe'
        : speech || transcribe
          ? 'audio'
          : image
            ? 'visual'
            : body?.kind === 'style'
              ? 'style'
              : 'text';
      context = await state.context(
        brand,
        postId,
        mode,
        [body?.prompt, body?.source].filter(s => typeof s === 'string').join(' ')
      );
    }

    return {context, voiceTone};
  } catch (cause) {
    return cause instanceof BrandError ? invalidBrand(cause) : unavailable();
  }
}
