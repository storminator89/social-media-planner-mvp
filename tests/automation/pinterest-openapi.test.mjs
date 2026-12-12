import test from 'node:test';
import assert from 'node:assert/strict';
import {automationOpenAPI as spec} from '../../modules/automation/openapi.mjs';
import {normalizeAutomationPostInput} from '../../modules/automation/post-service.mjs';
import {validPinBookmark} from '../../modules/social/pinterest.mjs';

const {CreatePost,ChannelContent,Publication,PinterestBoardPage}=spec.components.schemas;
const boards=spec.paths['/api/v1/pinterest/boards'].get;
const posts=spec.paths['/api/v1/posts'].post;
const examples=posts.requestBody.content['application/json'].examples;
const send=CreatePost.allOf.find(rule=>rule.if.properties.mode.enum.join(',')==='schedule,publish');
const channels=send.then.properties.channels;
const pin=channels.items.allOf.find(rule=>rule.if.properties.id.const==='pinterest').then;

test('the board page uses bearer authentication and a single optional opaque bookmark',()=>{
  assert.deepEqual(boards.security??spec.security,[{bearerAuth:[]}]);
  assert.equal(spec.components.securitySchemes.bearerAuth.scheme,'bearer');
  assert.equal(boards.parameters.length,1);
  const [{in:location,name,required,schema}]=boards.parameters;
  assert.deepEqual([location,name,required],['query','bookmark',false]);
  for(const cursor of ['a','opaque+bookmark/=&','~'.repeat(2048),'~'.repeat(2049),'','a b','\n','ä','\x7f']){
    const accepted=cursor.length>=schema.minLength&&cursor.length<=schema.maxLength&&new RegExp(schema.pattern).test(cursor);
    assert.equal(accepted,validPinBookmark(cursor));
  }
  assert.equal(boards.responses[200].content['application/json'].schema.$ref,'#/components/schemas/PinterestBoardPage');
  assert.deepEqual(PinterestBoardPage.properties.bookmark,{...schema,type:['string','null']});
  assert.deepEqual(PinterestBoardPage.required,['targetLabel','boards','bookmark']);
  assert.equal(PinterestBoardPage.additionalProperties,false);
  const list=PinterestBoardPage.properties.boards;
  assert.equal(list.maxItems,20);
  assert.deepEqual(list.items.required,['id','name']);
  assert.equal(list.items.additionalProperties,false);
  assert.equal(list.items.properties.id.pattern,ChannelContent.properties.boardId.pattern);
  assert.deepEqual(list.items.properties.name.maxLength,Publication.properties.boardName.maxLength);
  assert.match(boards.responses[400].description,/PIN_BOOKMARK_INVALID/);
  assert.match(boards.responses[409].description,/SOCIAL_TARGET_UNAVAILABLE/);
  assert.match(boards.responses[503].description,/PIN_BOARDS_UNAVAILABLE/);
  for(const flag of ['AUTOMATION_PUBLISH','SOCIAL_AUTOMATION','SOCIAL_SCHEDULING','PINTEREST_PUBLISHING','PINTEREST_AUTOMATION']){
    assert.ok(boards.description.includes('TAKT_'+flag+'_ENABLED=true'));
  }
});

test('the API requires one image and a string board ID only for Pinterest publication',()=>{
  assert.deepEqual(channels.items.properties.id.enum,Publication.properties.provider.enum);
  assert.ok(channels.items.properties.id.enum.includes('pinterest'));
  assert.equal(channels.maxItems,channels.items.properties.id.enum.length);
  assert.deepEqual(pin.required,['mediaIds','boardId']);
  assert.deepEqual(pin.properties.mediaIds,{minItems:1,maxItems:1});
  assert.equal(ChannelContent.dependentSchemas.boardId.properties.id.const,'pinterest');
  assert.deepEqual(send.else.properties.channels.items.not,{required:['boardId']});
  assert.equal(ChannelContent.properties.boardId.type,'string');
  const pattern=new RegExp(ChannelContent.properties.boardId.pattern);
  for(const boardId of ['1','9'.repeat(32),'9'.repeat(33),'0','001','1e2','-1','1 ','a','']){
    const input=structuredClone(examples.pinterestPublish.value);
    input.channels[0].boardId=boardId;
    if(pattern.test(boardId))assert.equal(normalizeAutomationPostInput(input).channels[0].boardId,boardId);
    else assert.throws(()=>normalizeAutomationPostInput(input),{status:400,code:'PIN_BOARD_INVALID'});
  }
  assert.equal(ChannelContent.additionalProperties,false);
  assert.ok(!Object.hasOwn(ChannelContent.properties,'link'));
  assert.match(ChannelContent.properties.mediaIds.description,/Pinterest requires one JPEG or PNG \(2 MiB\).*500 characters/);
  assert.match(posts.description,/link is null/);
  for(const code of ['PIN_BOARD_INVALID','INVALID_CHANNELS','UNKNOWN_MEDIA'])assert.ok(posts.responses[400].description.includes(code));
  for(const code of ['SOCIAL_TARGET_UNAVAILABLE','PIN_BOARD_INVALID','PIN_MEDIA_INVALID'])assert.ok(posts.responses[409].description.includes(code));
  assert.match(posts.responses[422].description,/INVALID_PIN_POST/);
});

test('a Pinterest text override leaves the shared caption available for longer LinkedIn text',()=>{
  const rules=send.then.allOf;
  const title=rules.find(rule=>rule.then.properties.title);
  const inherited=rules.find(rule=>rule.then.properties.text);
  assert.equal(title.if.properties.channels.contains.properties.id.const,'pinterest');
  assert.equal(title.then.properties.title.maxLength,100);
  assert.equal(inherited.if.properties.channels.contains.properties.id.const,'pinterest');
  assert.deepEqual(inherited.if.properties.channels.contains.not,{required:['text']});
  assert.equal(pin.properties.text.maxLength,800);
  assert.deepEqual(inherited.then.properties.text,pin.properties.text);
  for(const name of ['pinterestPublish','pinterestSchedule']){
    const input=examples[name].value;
    const channel=normalizeAutomationPostInput(input).channels.find(item=>item.id==='pinterest');
    assert.equal(channel.boardId,PinterestBoardPage.examples[0].boards[0].id);
    assert.equal(channel.mediaIds.length,1);
  }
  const mixed={...examples.pinterestSchedule.value,text:'A'.repeat(801)};
  assert.equal(normalizeAutomationPostInput(mixed).text,mixed.text);
  const inheritedText={...examples.pinterestPublish.value,text:mixed.text};
  assert.throws(()=>normalizeAutomationPostInput(inheritedText),{status:422,code:'INVALID_PIN_POST'});
});

test('only readable Pinterest receipts include a board name and no credential fields are advertised',()=>{
  assert.equal(Publication.if.properties.provider.const,'pinterest');
  assert.equal(Publication.if.properties.state.not.const,'unavailable');
  assert.deepEqual(Publication.then.required,['boardName']);
  assert.deepEqual(Publication.else.not,{required:['boardName']});
  assert.equal(Publication.additionalProperties,false);
  assert.doesNotMatch(JSON.stringify(spec),/access_?token|refresh_?token|client_?secret|keyring|credentials/i);
});
