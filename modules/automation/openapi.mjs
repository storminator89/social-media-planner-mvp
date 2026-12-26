import {LIMITS} from '../data/domain.mjs';
import {CHANNELS} from '../data/planner-targets.mjs';
import {AUTOMATION_PUBLISHERS} from './post-service.mjs';

const ref = name => ({$ref: '#/components/schemas/' + name});
const json = schema => ({'application/json': {schema}});
const error = description => ({description, content: json(ref('Error'))});
const response = (description, schema, headers) => ({
  description,
  content: json(ref(schema)),
  ...(headers ? {headers} : {}),
});

const id = {type: 'string', pattern: '^[A-Za-z0-9_-]{1,100}$'};
const pinBoardId = {type: 'string', pattern: '^[1-9][0-9]{0,31}$'};
const pinBoardName = {type: 'string', minLength: 1, maxLength: 200};
const pinBookmark = {type: 'string', minLength: 1, maxLength: 2048, pattern: '^[\\x21-\\x7e]+$'};
const pinChannel = {properties: {id: {const: 'pinterest'}}};
const pinField = maxLength => ({type: 'string', maxLength, pattern: '^[^\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]*$'});
const pinDescription = pinField(800);
const timestamp = {type: 'string', format: 'date-time'};
const nullableTimestamp = {type: ['string', 'null'], format: 'date-time'};
const mode = {type: 'string', enum: ['draft', 'plan', 'schedule', 'publish']};
const mediaTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];
const plannerStages = ['idea', 'draft', 'planned', 'archived', 'deleted'];
const publicationStates = ['scheduled', 'processing', 'published', 'rejected', 'unconfirmed', 'blocked',
  'cancelled', 'expired', 'not_armed', 'unavailable'];
const locationHeaders = {
  Location: {
    description: 'Read-only resource path for the accepted post.',
    schema: {type: 'string', format: 'uri-reference'},
  },
};
const pendingHeaders = {
  ...locationHeaders,
  'Retry-After': {
    description: 'Seconds to wait before polling while publication is pending.',
    schema: {type: 'integer', minimum: 1},
  },
};
const credentials = {
  '401': {
    ...error('A valid automation token is required.'),
    headers: {'WWW-Authenticate': {schema: {type: 'string'}}},
  },
  '503': error('The requested service is not ready.'),
};

export const automationOpenAPI = {
  openapi: '3.1.0',
  info: {
    title: 'Takt Automation API',
    version: '1.0.0',
    description: 'Save drafts and calendar entries for planner channels or request publication on Facebook, Instagram, LinkedIn, Threads and Pinterest.',
  },
  security: [{bearerAuth: []}],
  paths: {
    '/api/v1/results': {
      post: {
        operationId: 'replaceDailyResults',
        summary: 'Replace aggregate website counts by day and utm_content. No personal data.',
        security: [{resultsAuth: []}],
        requestBody: {required:true, content:json({type:'object',additionalProperties:false,required:['rows'],
          properties:{rows:{type:'array',minItems:1,maxItems:250,items:ref('DailyResults')}}})},
        responses: {
          '200': {description:'Daily counts accepted',content:json({type:'object',required:['accepted'],
            properties:{accepted:{type:'integer',minimum:1,maximum:250}}})},
          '400':error('Invalid day, link code or count.'),'409':error('Concurrent update or storage limit.'),
          '413':error('Request exceeds 64 KiB.'),'415':error('Send JSON.'),...credentials,
          '401':error('A dedicated results token is required.'),
        },
      },
    },
    '/api/v1/channels': {
      get: {
        operationId: 'listChannels',
        summary: 'List workspace channels and publication readiness',
        responses: {
          '200': response('Channels that can be used to create a post.', 'ChannelList'),
          ...credentials,
        },
      },
    },
    '/api/v1/pinterest/boards': {
      get: {
        operationId: 'listPinterestBoards',
        summary: 'List public boards owned by the connected Pinterest account',
        description: 'Use a returned board ID as a string in a Pinterest channel. A filtered page can be empty. Continue until bookmark is null. '
          + 'Pinterest automation requires TAKT_PINTEREST_AUTOMATION_ENABLED=true in addition to TAKT_AUTOMATION_PUBLISH_ENABLED=true, '
          + 'TAKT_SOCIAL_AUTOMATION_ENABLED=true, TAKT_SOCIAL_SCHEDULING_ENABLED=true and TAKT_PINTEREST_PUBLISHING_ENABLED=true. '
          + 'The workspace needs a Pinterest publishing grant, readable media storage and an active scheduler.',
        parameters: [{
          in: 'query',
          name: 'bookmark',
          required: false,
          description: 'Omit for the first page. Pass the previous bookmark once, URL-encoded. No other query parameters are accepted.',
          schema: pinBookmark,
        }],
        responses: {
          '200': response('Eligible boards and an optional cursor for the next page.', 'PinterestBoardPage'),
          '400': error('PIN_BOOKMARK_INVALID. Check the query parameter and bookmark.'),
          '409': error('SOCIAL_TARGET_UNAVAILABLE. Check Pinterest automation, account access, media storage and scheduler readiness.'),
          ...credentials,
          '503': error('PIN_BOARDS_UNAVAILABLE if the board list could not be read, or the API is unavailable.'),
        },
      },
    },
    '/api/v1/media': {
      post: {
        operationId: 'uploadMedia',
        summary: 'Upload a file to the workspace media library',
        parameters: [
          {
            in: 'header',
            name: 'X-Planner-File-Name',
            description: 'Percent-encoded file name.',
            schema: {type: 'string'},
          },
          {
            in: 'header',
            name: 'X-Planner-Alt-Text',
            description: 'Percent-encoded alternative text. Files attached to a post need non-blank alternative text. Pinterest publication uses the stored text, up to 500 characters.',
            schema: {type: 'string'},
          },
        ],
        requestBody: {
          required: true,
          description: 'Raw file bytes, up to 20 MiB. Publication has narrower provider-specific limits.',
          content: Object.fromEntries(mediaTypes.map(type => [type, {schema: {type: 'string', format: 'binary'}}])),
        },
        responses: {
          '201': response('Uploaded file. Use its ID in a post channel entry.', 'Media'),
          '400': error('Invalid file metadata.'),
          '413': error('File size or workspace quota exceeded.'),
          '415': error('The file or its media type is unsupported.'),
          '500': error('Storage could not complete the request.'),
          ...credentials,
        },
      },
    },
    '/api/v1/posts': {
      post: {
        operationId: 'createPost',
        summary: 'Save a post or request publication',
        description: 'Repeat a request with the original idempotency key and input to recover its post and reconcile pending work. '
          + 'Pinterest publication requires a boardId from GET /api/v1/pinterest/boards. Changing the board changes the request. '
          + 'The optional post title may contain up to 100 characters. The Pin description uses the channel text or inherited text, up to 800 characters. '
          + 'Both may be empty. Pins have no destination link (link is null). Omit link from the request.',
        parameters: [{
          in: 'header',
          name: 'Idempotency-Key',
          required: true,
          description: 'One stable key per intended operation within the workspace.',
          schema: {type: 'string', pattern: '^[A-Za-z0-9._:-]{1,128}$'},
        }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: ref('CreatePost'),
              examples: {
                draft: {value: {mode: 'draft', text: 'Ein Blick ins Studio', channels: [{id: 'facebook'}]}},
                perChannelMedia: {value: {
                  mode: 'draft', text: 'Am Samstag öffnen wir unser Studio.',
                  channels: [
                    {id: 'linkedin'},
                    {id: 'tiktok', text: '', mediaIds: ['studio-video']},
                    {id: 'pinterest', text: 'Ein Blick ins Studio', mediaIds: ['studio-foto']},
                  ],
                }},
                publish: {value: {mode: 'publish', text: 'Ein Blick ins Studio', channels: [{id: 'facebook'}]}},
                textChannels: {value: {mode: 'publish', text: 'Samstag ab 10 Uhr im Studio.',
                  channels: [{id: 'linkedin'}, {id: 'threads', text: 'Samstag ab 10 Uhr!'}]}},
                pinterestPublish: {value: {
                  mode: 'publish', title: 'Aus dem Studio', text: 'Unser neuer Linoldruck.',
                  channels: [{id: 'pinterest', mediaIds: ['uploaded-media-id'], boardId: '123'}],
                }},
                pinterestSchedule: {value: {
                  mode: 'schedule', title: 'Aus dem Studio', text: 'Vom Entwurf zum fertigen Druck.',
                  scheduledAt: '2027-01-15T10:00:00+01:00', timezone: 'Europe/Berlin',
                  channels: [{id: 'linkedin'}, {id: 'pinterest', text: 'Linoldruck', mediaIds: ['uploaded-media-id'], boardId: '123'}],
                }},
                schedule: {value: {
                  mode: 'schedule',
                  text: 'Ein Blick ins Studio',
                  scheduledAt: '2027-01-15T10:00:00+01:00',
                  timezone: 'Europe/Berlin',
                  channels: [{id: 'instagram', mediaIds: ['uploaded-media-id']}],
                }},
              },
            },
          },
        },
        responses: {
          '200': response('A previously accepted operation.', 'PostReceipt', locationHeaders),
          '201': response('The post was saved.', 'PostReceipt', locationHeaders),
          '202': response('At least one channel request is scheduled or processing.', 'PostReceipt', pendingHeaders),
          '400': error('Invalid post, channel, time or idempotency key. PIN_BOARD_INVALID for a missing or malformed boardId, INVALID_CHANNELS for a misplaced boardId, UNKNOWN_MEDIA for an unknown workspace file.'),
          '409': error('The key was already used with different input, or the request conflicts with current state. Check SOCIAL_TARGET_UNAVAILABLE, PIN_BOARD_INVALID for an inaccessible board, or PIN_MEDIA_INVALID for changed or unreadable image data.'),
          '413': error('The request body exceeds the allowed size.'),
          '415': error('A JSON request body is required.'),
          '422': error('The chosen provider or media combination cannot be published with this mode. INVALID_PIN_POST indicates invalid Pin text, title, image count, format, size or stored alternative text.'),
          ...credentials,
        },
      },
    },
    '/api/v1/posts/{id}': {
      get: {
        operationId: 'getPost',
        summary: 'Read an automation post and its channel receipts',
        parameters: [{in: 'path', name: 'id', required: true, schema: id}],
        responses: {
          '200': response('The current planning and publication status.', 'PostReceipt', {
            'Retry-After': pendingHeaders['Retry-After'],
          }),
          '404': error('No automation post with this ID was found in the workspace.'),
          ...credentials,
        },
      },
    },
    '/api/v1/openapi.json': {
      get: {
        operationId: 'getOpenAPI',
        summary: 'Read this OpenAPI description',
        security: [],
        responses: {
          '200': {description: 'An OpenAPI 3.1 document.', content: json({type: 'object'})},
        },
      },
    },
  },
  components: {
    securitySchemes: {
      resultsAuth: {type:'http',scheme:'bearer',bearerFormat:'64 hexadecimal characters, write-only results token'},
      bearerAuth: {type: 'http', scheme: 'bearer', bearerFormat: '64 hexadecimal characters'},
    },
    schemas: {
      DailyResults: {
        type:'object',additionalProperties:false,required:['day','code','visits','leads','signups','sales'],
        properties:{
          day:{type:'string',format:'date'},code:{type:'string',pattern:'^tk_[a-f0-9]{20}$'},
          ...Object.fromEntries(['visits','leads','signups','sales'].map(key=>[key,{type:'integer',minimum:0,maximum:10000000}])),
        },
      },
      CreatePost: {
        type: 'object',
        additionalProperties: false,
        required: ['mode', 'text', 'channels'],
        properties: {
          mode: {
            ...mode,
            description: 'Draft saves for editing, plan stores a calendar time, schedule sets an authorized publication time, and publish requests the next scheduler run.',
          },
          text: {type: 'string', maxLength: LIMITS.body, description: 'Base text inherited by channels with no text override.'},
          title: {type: 'string', maxLength: 200},
          tags: {type: 'array', maxItems: 20, items: {type: 'string', minLength: 1, maxLength: 60}},
          timezone: {type: 'string', examples: ['Europe/Berlin'], description: 'IANA display time zone.'},
          scheduledAt: {...timestamp, description: 'RFC 3339 timestamp with an explicit UTC or numeric offset, aligned to a full minute. For schedule, choose a time from one minute to 30 days ahead.'},
          channels: {
            type: 'array',
            maxItems: CHANNELS.length,
            items: ref('ChannelContent'),
            description: 'Use unique channel IDs. The publish and schedule modes support Facebook, Instagram, LinkedIn, Threads and Pinterest. Check canPublish for each channel before submitting.',
          },
        },
        allOf: [
          {
            if: {properties: {mode: {enum: ['plan', 'schedule']}}},
            then: {required: ['scheduledAt']},
            else: {not: {required: ['scheduledAt']}},
          },
          {
            if: {properties: {mode: {enum: ['plan', 'schedule', 'publish']}}},
            then: {properties: {channels: {minItems: 1}}},
          },
          {
            if: {properties: {mode: {enum: ['schedule', 'publish']}}},
            then: {properties: {channels: {
              maxItems: AUTOMATION_PUBLISHERS.length,
              items: {
                properties: {id: {enum: AUTOMATION_PUBLISHERS}},
                allOf: [
                  {if: {properties: {id: {const: 'instagram'}}},
                    then: {required: ['mediaIds'], properties: {mediaIds: {minItems: 1, maxItems: 1}}}},
                  {if: {properties: {id: {const: 'facebook'}}},
                    then: {properties: {mediaIds: {maxItems: 1}}}},
                  {if: {properties: {id: {enum: ['linkedin', 'threads']}}},
                    then: {properties: {mediaIds: {maxItems: 0}}}},
                  {if: pinChannel, then: {
                    required: ['mediaIds', 'boardId'],
                    properties: {mediaIds: {minItems: 1, maxItems: 1}, text: pinDescription},
                  }},
                ],
              },
            }}, allOf: [
              {if: {properties: {channels: {contains: pinChannel}}},
                then: {properties: {title: pinField(100)}}},
              // A longer shared caption remains valid when Pinterest has its own override.
              {if: {properties: {channels: {contains: {...pinChannel, not: {required: ['text']}}}}},
                then: {properties: {text: pinDescription}}},
            ]},
            else: {properties: {channels: {items: {not: {required: ['boardId']}}}}},
          },
        ],
      },
      ChannelContent: {
        type: 'object',
        additionalProperties: false,
        required: ['id'],
        dependentSchemas: {boardId: pinChannel},
        properties: {
          id: {...id, enum: CHANNELS.map(channel=>channel.id), description: 'Select an enabled channel from GET /api/v1/channels. X and YouTube support draft and plan only.'},
          boardId: {...pinBoardId, description: 'Required only for Pinterest in publish and schedule. Use an owned public board ID from GET /api/v1/pinterest/boards. Omit in every other case.'},
          text: {type: 'string', maxLength: LIMITS.body},
          mediaIds: {
            type: 'array',
            maxItems: LIMITS.mediaPerVariant,
            uniqueItems: true,
            items: id,
            description: 'Each channel may attach one video or up to ten images in display order. Omit mediaIds or use [] for no attachments. IDs can be reused across channels. For publish and schedule, Facebook accepts up to one JPEG or PNG (8 MiB), Instagram requires one JPEG (8 MiB) or MP4 Reel (8 MiB), Pinterest requires one JPEG or PNG (2 MiB) with non-blank stored alternative text up to 500 characters, and LinkedIn and Threads accept text only.',
          },
        },
      },
      PinterestBoardPage: {
        type: 'object',
        additionalProperties: false,
        required: ['targetLabel', 'boards', 'bookmark'],
        properties: {
          targetLabel: {type: 'string', pattern: '^@[A-Za-z0-9_]{1,64}$'},
          boards: {
            type: 'array',
            maxItems: 20,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'name'],
              properties: {id: pinBoardId, name: pinBoardName},
            },
          },
          bookmark: {...pinBookmark, type: ['string', 'null']},
        },
        examples: [{targetLabel: '@studio', boards: [{id: '123', name: 'Linoldruck'}], bookmark: null}],
      },
      ChannelList: {
        type: 'object',
        required: ['channels', 'publication'],
        properties: {
          channels: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'name', 'provider', 'enabled', 'canPublish'],
              properties: {
                id,
                name: {type: 'string'},
                provider: {type: 'string'},
                enabled: {type: 'boolean'},
                canPublish: {type: 'boolean'},
              },
            },
          },
          publication: {
            type: 'object',
            required: ['enabled', 'runnerReady'],
            properties: {enabled: {type: 'boolean'}, runnerReady: {type: 'boolean'}},
          },
        },
      },
      Media: {
        type: 'object',
        required: ['id', 'filename', 'mimeType', 'size', 'altText', 'createdAt'],
        properties: {
          id,
          filename: {type: 'string'},
          mimeType: {type: 'string', enum: mediaTypes},
          size: {type: 'integer', minimum: 1},
          altText: {type: 'string'},
          createdAt: timestamp,
        },
      },
      PostReceipt: {
        type: 'object',
        required: ['id', 'mode', 'state', 'createdAt', 'scheduledAt', 'planner', 'publications'],
        properties: {
          id,
          mode,
          state: {type: 'string', enum: [...plannerStages, ...publicationStates, 'partial'], description: 'Aggregate planning or publication status.'},
          createdAt: timestamp,
          scheduledAt: nullableTimestamp,
          planner: {
            type: 'object',
            required: ['stage', 'sourceMatches'],
            properties: {
              stage: {type: 'string', enum: plannerStages},
              sourceMatches: {type: 'boolean', description: 'The current post still matches the originally accepted content.'},
            },
          },
          publications: {type: 'array', items: ref('Publication')},
        },
      },
      Publication: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'channelId', 'provider', 'state'],
        if: {properties: {provider: {const: 'pinterest'}, state: {not: {const: 'unavailable'}}}},
        then: {required: ['boardName']},
        else: {not: {required: ['boardName']}},
        properties: {
          id: {type: 'string', pattern: '^(?:[a-f0-9]{64}|[A-Za-z0-9_-]{43})$'},
          channelId: id,
          provider: {type: 'string', enum: AUTOMATION_PUBLISHERS},
          boardName: {...pinBoardName, description: 'Pinterest destination at approval. Omitted when the receipt is unavailable.'},
          state: {
            type: 'string',
            enum: publicationStates,
            description: 'Pending states are scheduled and processing. Unavailable means the current status could not be read. Check unconfirmed outcomes before initiating another publication. Repeat the original request to reconcile not_armed while planner.sourceMatches is true.',
          },
          remoteId: {type: 'string', description: 'Provider ID after confirmed publication.'},
          scheduledAt: timestamp,
          reason: {type: 'string'},
          warning: {type: 'string'},
        },
      },
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {code: {type: 'string'}, message: {type: 'string'}},
          },
        },
      },
    },
  },
};
