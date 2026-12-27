import {releaseFormat} from './release-copy.mjs';
import {channelCopyFormat} from './channel-copy.mjs';
import {triageFormat, buildAIMessages, parseAIResult} from './contracts.mjs';
import {error, json, headers} from './http-response.mjs';
import {requestProvider} from './provider-transport.mjs';
import {personalConfig} from './model-settings.mjs';

const responseLimit = 128 * 1024;
const imageLimit = 8 * 1024 * 1024;
const imageBase64Limit = Math.ceil(imageLimit / 3) * 4;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

function draftResponse(result, input) {
  const performance = input.reference?.performance;
  if (!performance) return json({result});
  const evidence = Object.entries(performance).map(([provider, {goal, count}]) => ({provider, goal, count}));
  return json({result, evidence});
}

export function respondText(input, config, transport, timeoutMs, visual) {
  const [task, brief] = buildAIMessages(input);
  const format = input.channelVersions
    ? channelCopyFormat(input)
    : input.kind === 'release'
      ? releaseFormat
      : input.kind === 'triage'
        ? triageFormat
        : ['plan', 'adapt', 'experiment'].includes(input.kind)
          ? {
              type: 'json_schema',
              name: 'takt_plan',
              strict: true,
              schema: {
                type: 'object',
                additionalProperties: false,
                required: ['posts'],
                properties: {
                  posts: {
                    type: 'array',
                    items: {
                      type: 'object',
                      additionalProperties: false,
                      required: ['title', 'text'],
                      properties: {title: {type: 'string'}, text: {type: 'string'}}
                    }
                  }
                }
              }
            }
          : input.kind === 'short'
            ? {type: 'json_object'}
            : {
                type: 'json_schema',
                name: 'takt_text',
                strict: true,
                schema: {
                  type: 'object',
                  properties: {text: {type: 'string'}},
                  required: ['text'],
                  additionalProperties: false
                }
              };
  if (input.kind === 'short') brief.content = 'Return the storyboard as JSON.\n' + brief.content;
  const payload = {
    store: false,
    instructions: task.content,
    input: visual
      ? [
          {
            role: 'user',
            content: [
              {type: 'input_text', text: brief.content},
              {type: 'input_image', image_url: visual}
            ]
          }
        ]
      : brief.content,
    text: {format},
    max_output_tokens: ['plan', 'adapt', 'experiment', 'short', 'release'].includes(input.kind) ? 6000 : 3200
  };
  if (/^gpt-[56]/.test(config.model)) payload.reasoning = {effort: 'low'};
  return requestProvider(payload, config, transport, timeoutMs, responseLimit, body => {
    const parts = Array.isArray(body?.output)
      ? body.output.filter(item => item.type === 'message').flatMap(item => item.content ?? [])
      : [];
    if (parts.some(item => item.type === 'refusal'))
      return error(422, 'AI_PROVIDER_REFUSED', 'Für diesen Auftrag ist kein Vorschlag verfügbar.');
    const content = parts
      .filter(item => item.type === 'output_text')
      .map(item => item.text)
      .join('');
    const result =
      body?.status === 'completed' && !content.includes(config.key) ? parseAIResult(content, input) : null;
    return result
      ? draftResponse(result, input)
      : error(502, 'AI_OUTPUT_INVALID', 'Unvollständige Antwort. Bitte Auftrag präzisieren.');
  });
}

export function generate(input, config, transport, timeoutMs) {
  return requestProvider(
    {
      messages: buildAIMessages(input),
      stream: false,
      [config.maxTokensField]: ['plan', 'adapt', 'experiment', 'release'].includes(input.kind) ? 6000 : 2400
    },
    config,
    transport,
    timeoutMs,
    responseLimit,
    body => {
      const choice = body?.choices?.[0];
      if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') {
        return error(
          422,
          'AI_PROVIDER_REFUSED',
          'Der KI-Anbieter hat für diese Anfrage keinen Vorschlag erstellt.'
        );
      }
      const result =
        choice?.finish_reason !== 'length' && !choice?.message?.tool_calls?.length
          ? parseAIResult(choice?.message?.content, input)
          : null;
      if (!result)
        return error(502, 'AI_OUTPUT_INVALID', 'Der KI-Vorschlag war unvollständig. Bitte erneut versuchen.');
      return draftResponse(result, input);
    }
  );
}

function validScenePNG(bytes, size) {
  if (bytes.length < 57 || !pngSignature.every((value, index) => bytes[index] === value)) return false;
  const view = new DataView(bytes.buffer);
  if (
    view.getUint32(8) !== 13 ||
    view.getUint32(12) !== 0x49484452 ||
    view.getUint32(16) + 'x' + view.getUint32(20) !== size
  )
    return false;
  let hasPixels = false;
  for (let offset = 33; offset + 12 <= bytes.length; ) {
    const size = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    const end = offset + size + 12;
    if (end > bytes.length) return false;
    if (type === 0x49444154 && size > 0) hasPixels = true;
    if (type === 0x49454e44) return hasPixels && size === 0 && end === bytes.length;
    offset = end;
  }
  return false;
}

function sceneImage(body, size) {
  if (!Array.isArray(body?.data) || body.data.length !== 1) return null;
  const encoded = body.data[0]?.b64_json;
  if (
    typeof encoded !== 'string' ||
    encoded.length > imageBase64Limit ||
    encoded.length % 4 !== 0 ||
    !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)
  )
    return null;
  try {
    const decoded = atob(encoded);
    if (decoded.length > imageLimit) return null;
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i);
    return validScenePNG(bytes, size) ? bytes : null;
  } catch {
    return null;
  }
}

export function generateImage(prompt, config, transport, timeoutMs, size = '1024x1536', quality = 'medium') {
  return requestProvider(
    {prompt, n: 1, size, quality, output_format: 'png'},
    config,
    transport,
    timeoutMs,
    imageBase64Limit + responseLimit,
    body => {
      const image = sceneImage(body, size);
      return image
        ? new Response(image, {headers: {...headers, 'Content-Type': 'image/png'}})
        : error(
            502,
            'AI_IMAGE_INVALID',
            'Der KI-Anbieter hat kein gültiges PNG in der vorgesehenen Größe geliefert.'
          );
    }
  );
}

// Background briefings and explicit editorial requests use the same selected
// model without changing the saved preferences.
export function editorialGenerator(transport, timeoutMs = 60000) {
  return (profile, model, input) => respondText(input, {...personalConfig(profile), model}, transport, timeoutMs);
}
