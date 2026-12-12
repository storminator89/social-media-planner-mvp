import {mcpTools} from '../modules/automation/mcp.mjs';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {createStudioDelivery} from './studio-delivery.mjs';

const versions = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const identifier = {type:'string',pattern:'^[A-Za-z0-9_-]{1,100}$'};
const empty = {type:'object',additionalProperties:false};
const text = {type:'string',maxLength:20000};
const tools = [
  {
    name:'list_channels',
    description:'List the available Takt channel IDs for a Studio draft.',
    inputSchema:empty,
    annotations:{readOnlyHint:true},
  },
  {
    name:'deliver_short',
    description:'Save a rendered Short, image collection or caption as a Takt draft. Each asset path refers to a file in TAKT_STUDIO_ROOT.',
    inputSchema:{
      type:'object',required:['caption','channels'],additionalProperties:false,
      properties:{
        caption:text,
        channels:{type:'array',items:identifier,uniqueItems:true,maxItems:20},
        title:{type:'string',maxLength:200},
        tags:{type:'array',items:{type:'string',minLength:1,maxLength:60},maxItems:20},
        channelTexts:{type:'object',additionalProperties:text},
        assets:{type:'array',maxItems:10,items:{
          type:'object',required:['path','alt'],additionalProperties:false,
          properties:{
            path:{type:'string',minLength:1,maxLength:4096},
            alt:{type:'string',minLength:1,maxLength:2000},
          },
        }},
      },
    },
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true},
  },
  {
    name:'get_post_status',
    description:'Read the current state of a Takt API post by its ID.',
    inputSchema:{type:'object',required:['id'],additionalProperties:false,properties:{id:identifier}},
    annotations:{readOnlyHint:true},
  },
];

const proxyTools=mcpTools.filter(tool=>['list_media','create_post','import_posts'].includes(tool.name));
tools.push(...proxyTools,{
  name:'upload_media',description:'Upload a local image or video (up to 20 MiB) from TAKT_STUDIO_ROOT. Pass its id to create_post or import_posts.',
  inputSchema:tools[1].inputSchema.properties.assets.items,
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function runStudioMcp(delivery,{input=process.stdin,output=process.stdout}={}) {
  let version = null;
  let ready = false;
  const lines = createInterface({input,crlfDelay:Infinity});
  const handlers = new Map([
    ['upload_media',payload=>delivery.uploadFile(payload)],
    ...proxyTools.map(({name})=>[name,args=>delivery.mcpTool(name,args)]),
    ['list_channels',() => delivery.listChannels()],
    ['deliver_short',payload => delivery.deliverShort(payload)],
    ['get_post_status',({id}) => delivery.getPostStatus(id)],
  ]);
  async function send(id,value) {
    if(!output.write(JSON.stringify({jsonrpc:'2.0',id,...value})+'\n')) await once(output,'drain');
  }
  const reply = (id,result) => send(id,{result});
  const fail = (id,code,message) => send(id,{error:{code,message}});

  for await (const line of lines) {
    if(!line.trim()) continue;
    if(Buffer.byteLength(line) > 1024*1024) {
      await fail(null,-32600,'MCP request exceeds the maximum size.');
      continue;
    }
    let message;
    try { message = JSON.parse(line); } catch {
      await fail(null,-32700,'Invalid JSON.');
      continue;
    }
    if(!isRecord(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      await fail(null,-32600,'Invalid MCP request.');
      continue;
    }
    const {id,method,params} = message;
    if(!Object.hasOwn(message,'id')) {
      if(method === 'notifications/initialized' && version) ready = true;
      continue;
    }
    if(typeof id !== 'string' && !Number.isSafeInteger(id)) {
      await fail(null,-32600,'Invalid request ID.');
      continue;
    }
    if(method === 'ping') {
      await reply(id,{});
      continue;
    }
    if(method === 'initialize') {
      if(version || typeof params?.protocolVersion !== 'string') {
        await fail(id,-32602,'Expected one initialize request with a protocol version.');
        continue;
      }
      version = versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0];
      await reply(id,{protocolVersion:version,capabilities:{tools:{}},serverInfo:{name:'takt-studio',version:'1.0.0'}});
      continue;
    }
    if(!ready) {
      await fail(id,-32002,'Initialize the MCP connection first.');
      continue;
    }
    if(method === 'tools/list') {
      await reply(id,{tools});
      continue;
    }
    if(method !== 'tools/call') {
      await fail(id,-32601,'Method not found.');
      continue;
    }
    const call = handlers.get(params?.name);
    const args = params?.arguments ?? {};
    if(!call || !isRecord(args)) {
      await fail(id,-32602,'Expected a registered tool and an argument object.');
      continue;
    }
    if(params.name === 'list_channels' && Object.keys(args).length ||
       params.name === 'get_post_status' && Object.keys(args).some(key=>key !== 'id')) {
      await fail(id,-32602,'Unexpected tool arguments.');
      continue;
    }
    try {
      const data = await call(args);
      if(proxyTools.some(tool=>tool.name===params.name)){
        await reply(id,data);
        continue;
      }
      const content = [{type:'text',text:JSON.stringify(data)}];
      const structuredContent = version >= '2025-06-18' ? {structuredContent:data} : {};
      await reply(id,{content,...structuredContent});
    } catch (error) {
      await reply(id,{isError:true,content:[{type:'text',text:error.message}]});
    }
  }
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await runStudioMcp(await createStudioDelivery());
  } catch (error) {
    process.stderr.write('Takt Studio MCP: '+error.message+'\n');
    process.exitCode = 1;
  }
}
