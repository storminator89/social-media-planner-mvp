import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarSlots, selectCalendarSlot, renderDayPlan, loadCalendarRange, rememberCalendarRange} from '../../public/calendar-appointments.js';
import {searchPlanner} from '../../public/planner-search.js';
import {editorialMedia, videoDraftChannels, planningInsights, renderMediaLibrary, renderPlanningInsights} from '../../public/editorial-dashboard.js';
import {proposeCalendarReschedule} from '../../public/calendar-reschedule.js';
import {readFolderDraft} from '../../public/folder-draft.js';

const day = '2027-01-11';
const now = new Date('2027-01-11T08:30:00Z');
const date = new Date(day + 'T12:00');
const period = {start: date, end: date};
const image = {id: 'photo', url: '/api/planner/media/photo', type: 'image/png', name: 'Stadtfenster.png', alt: 'Beleuchtetes Fenster'};
const channel = (id, slots, options = {}) => ({
  id, name: id === 'instagram' ? 'Instagram' : 'LinkedIn', enabled: true,
  postingSchedule: {schemaVersion: 1, timezone: 'UTC', paused: false, minimumGapMinutes: 45,
    overlapChoice: 'reject', slots: slots.map((time, index) => ({id: id + index, time, weekday: 1})), ...options}
});
const post = (id, hour, extra = {}) => ({
  id, status: 'scheduled', title: '', text: 'Fenster am Morgen', tags: ['Winter'],
  channels: ['instagram'], timeZone: 'UTC', mediaItems: [image], variantTexts: {instagram: 'Stadtansicht'},
  scheduledAt: day + 'T' + hour, scheduledInstant: day + 'T' + hour + ':00.000Z',
  scheduleBinding: null, ...extra
});
const fixture = () => ({
  revision: 3, settings: {timezone: 'UTC'},
  channels: [channel('instagram', ['08:00','10:00','14:00']),channel('linkedin', ['15:00'], {paused: true})],
  posts: [post('planned', '10:15'), post('later', '11:01', {channels:['linkedin']})]
});

test('visible slots check time, paused channels and hidden occupancy before creating a binding', () => {
  const state = fixture(), before = structuredClone(state);
  const slots = calendarSlots(state, period, {now});
  assert.deepEqual(slots.map(slot => [slot.target.id, slot.candidate.local]), [['instagram', day + 'T14:00']]);
  assert.deepEqual(calendarSlots(state, period, {channel: 'linkedin', now}), []);
  const selected = selectCalendarSlot(state, period, {channel: 'instagram', instant: slots[0].candidate.instant}, now);
  assert.equal(selected.scheduleBinding.sourceRevision, 3);
  assert.equal(selected.scheduleBinding.refs[0].slotId, 'instagram2');
  assert.deepEqual(state, before);
  state.posts.push(post('new-occupancy', '14:15'));
  assert.throws(() => selectCalendarSlot(state, period, {channel: 'instagram', instant: slots[0].candidate.instant}, now), /nicht mehr frei/);
});

test('a posting slot is shown on its display civil day even when the channel uses another zone', () => {
  const state = fixture();
  state.settings.timezone = 'Asia/Tokyo';
  state.channels = [channel('instagram', ['17:00'])];
  state.posts = [];
  const next = new Date('2027-01-12T12:00');
  const actual = calendarSlots(state, {start: next, end: next}, {now});
  assert.deepEqual(actual.map(slot => slot.candidate.local), ['2027-01-12T02:00']);
});

test('a day groups empty hours and preserves chronological posts, slots and drop targets', () => {
  const early = {...post('early', '04:15'), calendarTime: {local: day + 'T04:15'}};
  const late = {...post('late', '23:15'), calendarTime: {local: day + 'T23:15'}};
  const slots = [{candidate: {local: day + 'T14:30'}}];
  const html = renderDayPlan([early, late], slots, {
    day, zone: 'UTC', now, renderPost: row => '<p>' + row.id + '</p>',
    renderSlot: () => '<button>Posting-Zeit</button>'
  });
  assert.match(html, /04:00[\s\S]*early/);
  assert.doesNotMatch(html, /07:00/);
  assert.match(html, /aria-current="time">08:00/);
  assert.doesNotMatch(html, /data-calendar-time="08:00"/);
  assert.match(html, /day-plan-gap[\s\S]*data-calendar-time="09:00"[\s\S]*Posting-Zeit[\s\S]*day-plan-gap[\s\S]*late/);
  const createHours = [...html.matchAll(/data-calendar-hour="([^"]+)"/g)].map(match => match[1]);
  const dropHours = [...html.matchAll(/data-calendar-time="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(createHours, Array.from({length: 15}, (_, index) => String(index + 9).padStart(2, '0') + ':00'));
  assert.deepEqual(dropHours, createHours);
  const proposal = proposeCalendarReschedule(post('planned', '10:15'), day, 'UTC', {time: '11:00'});
  assert.equal(proposal.local, day + 'T11:00');
  assert.equal(proposal.unchanged, false);
  assert.throws(() => proposeCalendarReschedule(post('planned', '10:15'), day, 'UTC', {time: '29:01'}), /Uhrzeit/);
});

test('calendar range remembers explicit choices and remains usable without local storage', () => {
  const memory = new Map(), browser = {
    localStorage: {getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value)},
    matchMedia: () => ({matches: true})
  };
  assert.equal(loadCalendarRange(browser), 'day');
  rememberCalendarRange('month', browser);
  rememberCalendarRange('bad', browser);
  assert.equal(loadCalendarRange(browser), 'month');
  assert.equal(loadCalendarRange({get localStorage(){throw Error();}, matchMedia: () => ({matches: false})}), 'week');
});

test('search finds confirmed variants and tags and excludes private records when loading fails', () => {
  const state = fixture();
  assert.ok(searchPlanner(state, 'Kalender').some(result => result.view === 'calendar'));
  const hits = searchPlanner(state, 'stadtansicht winter').filter(result => result.kind === 'post');
  assert.equal(hits.length, 2);
  assert.ok(hits.every(result => ['planned','later'].includes(result.id)));
  assert.ok(searchPlanner(state, 'stadtansicht winter', {available:false}).every(result => !Object.hasOwn(result, 'id')));
});

test('media library deduplicates owned images and ignores off-origin assets', () => {
  const state = fixture();
  state.posts.push(post('foreign','11:08',{mediaItems:[{...image,id:'wrong',url:'https://example.test/other'}]}));
  const result = editorialMedia(state);
  assert.equal(result.length, 1);
  assert.equal(result[0].usageCount, 2);
  assert.match(renderMediaLibrary(state,{query:'fenster'}),/data-library-copy="photo"/);
  assert.doesNotMatch(renderMediaLibrary(state,{query:'x'}),/data-library-copy=/);
});

test('the library can plan a described, unambiguous video from the post or a channel variant', () => {
  const film = {id:'film', url:'/api/planner/media/film', type:'video/mp4', name:'Film.mp4', alt:'Blick auf die Stadt'};
  const state = fixture();
  state.posts[0].channels.push('youtube');
  state.posts[0].channelMediaItems = {instagram:[image], youtube:[film]};
  const html = () => renderMediaLibrary(state,{kind:'video'});
  assert.match(html(),/data-library-copy="film"/);
  state.posts[1].mediaItems = [{...film}];
  assert.equal(editorialMedia(state).find(item=>item.id==='film').usageCount,2);
  assert.match(html(),/aria-label="Beitrag planen mit Film.mp4"/);
  state.posts[1].mediaItems[0].alt = 'Andere Beschreibung';
  assert.doesNotMatch(html(),/data-library-copy=/);
  assert.match(html(),/data-library-preview="film"/);
  state.posts[0].channelMediaItems.youtube = [];
  state.posts[1].mediaItems[0].alt = '  ';
  assert.match(html(),/data-library-preview="film"/);
  assert.doesNotMatch(html(),/data-library-copy=/);
  for (const invalid of [{name:'a'.repeat(256)}, {url:'https://example.test/film'}, {alt:'a'.repeat(2001)}, {dataUrl:'data:video/mp4;base64,QQ=='}]) {
    state.posts[1].mediaItems = [{...film,...invalid}];
    assert.doesNotMatch(html(),/data-library-(?:copy|preview)=/);
  }
});

test('a new video draft only suggests a single enabled, supported channel that used this clip', () => {
  const film = {id:'film',type:'video/webm'};
  const state = fixture();
  state.channels.push(channel('youtube',[]),channel('tiktok',[]));
  const first = state.posts[0];
  first.mediaItems = [film];
  assert.deepEqual(videoDraftChannels(state,film),[]);
  first.channels = ['instagram','youtube','tiktok'];
  first.channelMediaItems = {instagram:[film], youtube:[film], tiktok:[image]};
  assert.deepEqual(videoDraftChannels(state,film),['youtube']);
  first.channelMediaItems.tiktok = [film];
  assert.deepEqual(videoDraftChannels(state,film),[]);
  state.channels.find(c=>c.id==='youtube').enabled = false;
  assert.deepEqual(videoDraftChannels(state,film),['tiktok']);
  film.type = 'video/mp4';
  assert.deepEqual(videoDraftChannels(state,film),[]);
  state.channels = state.channels.filter(c=>c.id!=='tiktok');
  assert.deepEqual(videoDraftChannels(state,film),['instagram']);
});

test('the library exposes media actions and distinguishes an empty catalog from a search mismatch', () => {
  const state = fixture();
  const full = renderMediaLibrary(state);
  assert.match(full,/data-library-preview="photo" aria-label="[^"]+ ansehen"/);
  assert.match(full,/data-library-copy="photo"><svg[^>]*aria-hidden="true"[^>]*>[^\n]*<\/svg>Beitrag planen/);
  assert.match(full,/data-library-kind="all" aria-pressed="true" class="button selected"><svg/);
  assert.match(full,/data-library-kind="image" aria-pressed="false" class="button"><svg/);
  assert.match(full,/role="status">1 Datei/);
  assert.doesNotMatch(full,/Beleuchtetes Fenster/);
  const filtered = renderMediaLibrary(state,{kind:'video'});
  assert.match(filtered,/Keine passenden Medien/);
  assert.match(filtered,/data-action="library-reset"><svg[^>]*aria-hidden="true"[^>]*>[^\n]*<\/svg>Filter zurücksetzen/);
  assert.match(filtered,/editorial-empty-filtered/);
  assert.match(filtered,/role="status" class="sr-only">0 Dateien/);
  const empty = renderMediaLibrary({...state,posts:[]});
  assert.match(empty,/class="editorial-empty editorial-empty--media">/);
  assert.match(empty,/data-action="new-post"><svg[^>]*aria-hidden="true"[^>]*>[^\n]*<\/svg>Beitrag erstellen/);
  assert.match(renderMediaLibrary(null,{available:false}),/Medienbibliothek konnte nicht geladen werden/);
});

test('media search reveals a matching description or source title only when needed', () => {
  const state = fixture();
  const picture={...image,alt:'Fenster mit <Detail> und Laterne'};
  state.posts=state.posts.map(item=>({...item,title:'Recherche für das Herbstmotiv',mediaItems:[picture]}));
  assert.match(renderMediaLibrary(state,{query:'laterne stadtfenster'}),/<p class="editorial-match"><strong>Beschreibung<\/strong> · Fenster mit &lt;Detail&gt; und Laterne<\/p>/);
  assert.match(renderMediaLibrary(state,{query:'herbstmotiv'}),/<p class="editorial-match"><strong>Beitrag<\/strong> · Recherche für das Herbstmotiv<\/p>/);
  assert.doesNotMatch(renderMediaLibrary(state,{query:'stadtfenster'}),/editorial-match/);
  assert.doesNotMatch(renderMediaLibrary(state),/editorial-match|Fenster mit/);
});

test('planning statistics use real future dates, weekdays and channel membership', () => {
  const state = fixture();
  state.posts.push(post('past','08:00'), post('draft','12:00',{status:'draft',scheduledAt:null,scheduledInstant:null,text:'Vertraulicher Entwurf'}));
  const report = planningInsights(state, 7, now);
  assert.equal(report.count, 2);
  assert.equal(report.days, 1);
  assert.equal(report.drafts, 1);
  assert.deepEqual(report.channels,[{name:'Instagram',count:1},{name:'LinkedIn',count:1}]);
  assert.equal(report.busiest[0].day,day);
  const analysis = renderPlanningInsights(state, {days:7,now}).match(/href="\/studio\.html#analysis"[^>]+data-studio-analysis="([^"]+)"/)?.[1];
  assert.match(analysis,/Geplante Termine: 2\. Tage mit Terminen: 1/);
  assert.match(analysis,/Instagram: 1/);
  assert.doesNotMatch(analysis,/Vertraulicher Entwurf/);
});

test('posting time coverage distinguishes booked, gap-blocked and genuinely free times', () => {
  const state = fixture();
  state.channels[0].postingSchedule.slots.push({id:'extra',weekday:1,time:'16:00'});
  state.channels.push({id:'mastodon',name:'Mastodon',enabled:false,postingSchedule:null});
  state.posts.push(post('booked','14:00'), post('draft','16:00',{status:'draft',scheduledAt:null,scheduledInstant:null}));
  const before = structuredClone(state);
  const {coverage} = planningInsights(state,7,now);
  assert.deepEqual(coverage[0], {
    name:'Instagram', status:'active', offered:3, covered:1, free:1, blocked:1,
    next:[{instant:day+'T16:00:00.000Z',day}]
  });
  assert.equal(coverage[1].status,'paused');
  assert.equal(coverage[1].offered,0);
  assert.equal(coverage[2].status,'disabled');
  assert.deepEqual(state,before);
});

test('coverage uses the display civil day across zones, skips DST gaps and keeps the configured fold', () => {
  const state = fixture();
  state.posts = [];
  state.settings.timezone = 'America/New_York';
  state.channels = [channel('instagram',['02:30'],{timezone:'Europe/Berlin',overlapChoice:'later'})];
  state.channels[0].postingSchedule.slots[0].weekday = 0;
  assert.equal(planningInsights(state,7,new Date('2027-03-27T18:00Z')).coverage[0].offered,0);

  const date = '2027-10-30';
  const report = planningInsights(state,7,new Date(date+'T20:00Z')).coverage[0];
  assert.deepEqual(report.next,[{instant:'2027-10-31T01:30:00.000Z',day:date}]);
});

test('coverage keeps every slot in a 90-day window and limits the quick links', () => {
  const state = fixture();
  state.posts = [];
  const schedule = state.channels[0].postingSchedule;
  schedule.slots = Array.from({length: 14}, (_, index) => ({
    id:String(index), weekday:index % 7, time:index < 7 ? '10:00' : '14:00'
  }));
  const row = planningInsights(state,90,now).coverage[0];
  assert.equal(row.offered,180);
  assert.equal(row.free,180);
  assert.equal(row.next.length,3);
});

test('posting time coverage escapes names and links to the correct calendar day', () => {
  const state = fixture();
  state.channels[0].name = '<Kanal>';
  const html = renderPlanningInsights(state,{days:7,now});
  assert.match(html,/<details class="insights-coverage" open>\s*<summary><span>Belegung der Posting-Zeiten/);
  assert.match(html,/title="Durch den Mindestabstand blockiert">Blockiert/);
  assert.match(html,/data-insight-day="2027-01-11" aria-label="[^"]+ &lt;Kanal&gt; im Kalender öffnen"/);
  assert.match(html,/Kalender öffnen"><svg[^>]*aria-hidden="true"[^>]*>/);
  assert.match(html,/<time datetime="2027-01-11T14:00:00.000Z">/);
  assert.match(html,/Posting-Zeiten pausiert/);
  assert.doesNotMatch(html,/<Kanal>/);
  const noSchedules = {...state,channels:state.channels.map(channel => ({...channel,postingSchedule:null}))};
  assert.match(renderPlanningInsights(noSchedules,{days:7,now}),/<details class="insights-coverage" >/);
});

function folderFile(name, content, type = 'text/plain', folder = 'Serie') {
  const file = new File([content], name, {type});
  Object.defineProperty(file, 'webkitRelativePath', {value: folder + '/' + name});
  return file;
}

test('folder entries preserve natural image order, matching descriptions and caption precedence', async () => {
  const draft = await readFolderDraft([
    folderFile('10.png','image','image/png'), folderFile('2.png','image','image/png'),
    folderFile('caption.txt','Fallback'), folderFile('post.md','Caption'),
    folderFile('alt_text.txt','First\nSecond'), folderFile('publication.json','ignored')
  ],{prepareImages: async files => files.map(file => ({name:file.name,type:file.type,alt:''}))});
  assert.equal(draft.title, 'Serie');
  assert.equal(draft.text, 'Caption');
  assert.deepEqual(draft.mediaItems.map(media => [media.name, media.alt]), [['2.png','First'],['10.png','Second']]);
});

test('folder preparation uses a single video, rejects multiple folders and discards stale work', async () => {
  const video = folderFile('clip.mp4','video','video/mp4'), image = folderFile('cover.png','image','image/png');
  const draft = await readFolderDraft([image,video],{prepareVideo:async file => ({name:file.name,type:file.type,alt:''})});
  assert.deepEqual(draft.mediaItems.map(media => media.name), ['clip.mp4']);
  await assert.rejects(readFolderDraft([video, folderFile('post.md','Other','text/plain','Anders')]), /genau einen/);
  assert.equal(await readFolderDraft([video],{current:()=>false,prepareVideo:()=>assert.fail('stale job')}), null);
});

test('media library keeps reset available even when search is active without saved files',()=>{
  const state={...fixture(),posts:[]};
  assert.match(renderMediaLibrary(state),/class="library-media-toolbar" hidden/);
  assert.match(renderMediaLibrary(state,{query:'test'}),/data-action="library-reset"/);
  assert.match(renderMediaLibrary(state,{kind:'video'}),/data-action="library-reset"/);
});

test('planning chart groups future appointments by local day and keeps empty dates navigable', () => {
  const state = fixture();
  state.settings.timezone = 'Asia/Tokyo';
  state.posts.push(post('late', '23:15'), post('past', '08:00'), post('unfinished', '12:00', {status: 'draft'}));
  const report = planningInsights(state, 7, now);
  assert.deepEqual(report.timeline.map(item => item.count), [2, 1, 0, 0, 0, 0, 0]);
  assert.equal(report.timeline.reduce((sum, item) => sum + item.count, 0), report.count);
  assert.equal(report.timeline[1].day, '2027-01-12');
  assert.equal(report.busiest.length, 2);
  const html = renderPlanningInsights(state, {days: 7, now});
  assert.equal(html.match(/data-caption=/g)?.length, 7);
  assert.match(html, /data-insight-day="2027-01-17" data-caption="[^"]*Keine Termine"/);
  assert.equal(html.match(/tabindex="0"/g)?.length, 1);
});
