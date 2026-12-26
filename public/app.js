import {openExperiments} from './experiments.js';
import {communityTopics} from './workflows/community-topics.mjs';
import {openResults} from './outcomes.js';
import {insertAttribution} from './outcome-stats.js';
import {openCampaigns} from './campaigns.js';
import {calendarBatch} from './campaign-core.js';
import {morningHome} from './morning.js';
import {showRadarHome} from './content-radar.js';
import {autopilotEntry} from './autopilot-start.js';
import {openRelease} from './release.js';
import {showDaily} from './daily.js';
import {showWeeklyHome} from './ai-weekly.js';
import {createDeliveryWatch} from './delivery-health.js';
import {storageSummary,createArchiveBrowser,archiveNavigation} from './planner-storage.js';
import {LIMITS as plannerLimits} from './data-client/domain.mjs';
import {plannerKey} from './planner-keys.js';
import {showGalleryPreview} from './gallery-viewer.js';
import {brandPicker} from './ai-brands.js';
import {openAIPlan,proposalTime,proposalLabel} from './ai-plan.js';
import {takePost,describeImage} from './ai-gallery.js';
import {openAIDesk,registerAIComposer,openPlannerAI} from './ai-desk.js';
import {calendarActivity,renderActivity,activitySummary} from './calendar-activity.js';
import {PLANNER_IMAGE_BYTES} from './data-client/planner-targets.mjs';
import {createComposerConnection,createComposerReview,createComposerAccountReview,createComposerImmediateReview,loginSupportsMedia} from './composer-review.js';
import {createComposerLogin} from './composer-login.js';
import {createComposerAccounts} from './composer-accounts.js';
import {batchCandidates,createBatchCandidateReader,batchConnections,createBatchConnectionsReader,immediateCandidates,createImmediateReader} from './queue-batch-candidates.js';
import {batchConnectionsButton,openBatchConnections} from './queue-batch-connections.js';
import {captureBatchConnection,startBatchConnection} from './queue-batch-login.js';
import {batchShortcut,openBatchSchedule,immediateShortcut,openBatchImmediate} from './queue-batch.js';
import {actionIcon as icon,channelIconName} from './takt-icons.js';
import {imageOnlyPlanningAllowed} from './image-only-planning.js';
import {effectiveMediaItems} from './workflows/media-items.mjs';
import {canHandoffMastodon,sameComposerRoute,queueDeliveryRenderer,openQueuedX,queuedAccount,queuedRenewal,queuedLogin,queuedLoginReview,queuedReturnProvider} from './queue-delivery.js';
import {consumeBlueskyLogin} from './bluesky-login.js';
import {consumeQueueLogin,createQueueLoginRetry,forgetQueueLogin,queueLoginProviders,readQueueLogins,rememberQueueLogin,startQueueLogin} from './queue-login.js';
import {renewSocialPublisher,socialIds} from './social-accounts.js';
import {youtubePlannerReference,loadYoutubePlannerVideo} from './youtube-planner.js';
import {createYouTubeConnectionClient} from './youtube-connection.js';
import {loadYouTubeHistory} from './publication-journal.js';
import {preparePlanningExport,includeArchivedPosts} from './planning-export.js';
import {createCalendarFile} from './calendar-export.js';
import {renderDraftGroups,restoreDraftCardFocus} from './draft-groups.js';
import {createIdeaReuse} from './idea-reuse.js';
import {captureWorkspaceChannelMedia,projectWorkspaceChannelMedia} from './workspace-channel-media.js';
import {channelMediaEligible} from './channel-media.js';
import {createChannelMediaUI} from './channel-media-ui.js';
import { createOriginalPreservation } from './preserve-video-original.js';
import {createVideoTailEditor} from './video-tail-editor-router.js';
import {isVideoMedia,prepareComposerVideo,createVideoPreviewURLs} from './composer-video.js';
import {installComposerFileDrop} from './composer-file-drop.js';
import {prepareImageBatch} from './composer-image-batch.js';
import {createComposerMedia} from './composer-media.js';
import {copySavedImage} from './saved-alt-copy.js';
import {createDraftLabelsUI} from './draft-labels-ui.js';
import {createDraftReplaceUI} from './draft-replace-ui.js';
import {createReturnDraftsUI} from './return-drafts-ui.js';
import {savedTextCatalog,resolveSavedText,insertSavedText} from './saved-texts.js';
import {createSavedTextPicker} from './saved-text-picker.js';
import {createPostTemplatePicker} from './post-template-picker.js';
import {createDraftBatchUI} from './draft-batch-ui.js';
import {createArchiveDraftsUI} from './archive-drafts-ui.js';
import {createDateShiftUI, dateShiftProblem} from './date-shift-ui.js';
import {calendarSlots, selectCalendarSlot, renderDayPlan, renderCalendarEntries, loadCalendarRange, rememberCalendarRange} from './calendar-appointments.js';
import {createPlannerSearch,plannerSearchPage,plannerViews} from './planner-search.js';
import {defaultPostChannels} from './composer-shelf.js';
import {editorialMedia, videoDraftChannels, renderMediaLibrary, insightPeriods, renderPlanningInsights, stageStudioAnalysis} from './editorial-dashboard.js';
import {readFolderDraft} from './folder-draft.js';
import {backlogStages, renderBacklog} from './editorial-backlog.js';
import {canPrefillX,editorialHandoff, mountEditorialHandoff} from './editorial-handoff.js';
import {createManualPublicationClient} from './manual-publication.js';
import {JOURNAL_FILTERS,loadBlueskyHistory,loadMastodonHistory,loadMetaHistory,loadMetaSchedule,loadSocialHistory,renderPublicationJournal,renderQueueModes,socialProviders} from './publication-journal.js';
import {createQueueSwapUI} from './queue-swap-ui.js';
import {createQueuePriorityUI} from './queue-priority-ui.js';
import {createQueueReflowUI} from './queue-reflow-ui.js';
import {splitDraftEligible,prepareDraftSplit,draftSplitMatches} from './channel-draft-split.js';
import {editorSets} from './channel-sets.js';
import {editorSlotCheck} from './slot-check.js';
import {defaultSlot,clockValue,installLaunchpad} from './launchpad.js';
import {seriesButton,installSeries} from './series-ui.js';
import {draftShelf,connectDraftShelf} from './calendar-drafts.js';
import {createCalendarRescheduler} from './calendar-reschedule-ui.js';
import {savedImageCatalog,resolveSavedImage,decodeSavedImage} from './saved-images.js';
import {createSavedImagePicker} from './saved-image-picker.js';
import {installPlanningClock,planningClockKey} from './planning-clock.js';
import {renderChannelTextReview} from './channel-text-review.js';
import {loadedImageSize,renderChannelMediaReview} from './channel-media-review.js';
import {renderPlanningGuidance,renderPlanningHint} from './planning-guidance.js';
import {renderChannelQueue,renderQueueDeliveryGroup,channelQueue,queueCalendarDay,queuePriorityAvailable,QUEUE_STATUSES} from './channel-queue.js';
import {createImageStudio} from './image-studio.js';
import {installVisualEditor,updateVisualPresentation} from './visual-editor.js';
import {draftSequence,installDraftViewer} from './draft-viewer.js';
import {homeOverview,renderHomeOverview} from './home-overview.js';
import {createHomeActions} from './home-actions.js';
import {createPlannerImportUI} from './planner-import-ui.js';
import {focusComposerErrors} from './composer-feedback.js';
import {installComposerAI} from './composer-ai.js';
import { calendarPosts, calendarTime, planningStatus } from './calendar-model.js';
import {refreshMastodonPlanningStatus,clearMastodonPlanningStatus} from './mastodon-planning.js';
import {createWorkspaceUI} from './workspace-ui.js';
import {workspaceRestoreDecision,workspaceRestoreMedia} from './workspace-restore.js';
import { postLabelOptions, editedPostLabels, imageAltIsReadOnly } from './post-labels.js';
import { createConnectionsPanel } from './connections.js';
import { parseIdeaTags, formatIdeaTags, createIdea, updateIdea, prepareIdeaDraft, commitIdeaDraft, filterIdeas } from './workflows/ideas.mjs';
import { validateIdea, ideaTitle } from './ideas.js';
import { createSavedQueuePanel } from './saved-queue-panel.js';
import { createTimingPanel } from './posting-insights.js';
import { createPostingTimesUI } from './posting-times-ui.js';
import { createEditorTiming } from './editor-timing.js';
import { inspectScheduleBinding } from './workflows/posting-schedules.mjs';
import { duplicateTaktDraft } from './workflows/queue.mjs';
import { effectiveText, hasTextVariant, selectedVariantTexts, variantCount, inheritedChannels } from './variants.js';
import { CHANNELS, dateKey, addDays, startOfWeek, localDateTime, displayTitle, characterCount, validatePost, filterPosts, normalizeState, defaultTimeZone, zonedNow, zonedInstant, isTimeZone } from './model.js';
import { browserStore, loadInitialState } from './store.js';
const $=s=>document.querySelector(s);const $$=s=>[...document.querySelectorAll(s)];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hydrateIcons=(root=document)=>root.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const platform=(id,size='')=>{const c=CHANNELS.find(c=>c.id===id);return c?`<span class="platform-icon ${size}" data-platform-color="${c.id}" title="${esc(c.name)}" ${size==='small'?`role="img" aria-label="${esc(c.name)}"`:'aria-hidden="true"'}>${icon(channelIconName(id))}</span>`:''};
const stack=channels=>`<span class="platform-stack">${channels.map(id=>platform(id,'small')).join('')}</span>`;
const days=['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
const dateLabel=(date,options={})=>new Date(date).toLocaleDateString('de-DE',options);
const videoPreviewURLs=createVideoPreviewURLs();
let videoSelectionController=null,videoWorkspaceVersion=2;
let composerChannelMedia=null,channelMediaUI=null,channelPreviewIndex={},channelMediaFenced=false;
const mediaSource=media=>(isVideoMedia(media)&&media?.dataUrl?videoPreviewURLs.source(media):media?.dataUrl)||(media?.url&&/^\/api\/planner\/media\/[A-Za-z0-9_-]+$/.test(media.url)?media.url:null);
const config=window.TaktConfig||{};
const store=window.TaktStore||browserStore;
const archiveBrowser=createArchiveBrowser();
let autopilotStart=null,homeMorning=null;
let plannerLoaded=false;const homeExpanded=new Set();
const composerImages=createComposerMedia();
let imageStudioTicket=null;
let mediaBatchGeneration=null;
let draftGrouping='none';
let backlogStage='all',backlogLayout='list';
let mediaKind='all', mediaQuery='', insightsDays=30, folderImportRun=0;
let state,view='home',range='week',anchor=startOfWeek(addDays(new Date(),7)),channel='all',query='',editingId=null,composerMedia=null,composerCover=null,initialEditor='',toastTimer,undoAction=null,saving=false,returnFocus=null,localFallback=false,composerBaseText='',composerVariantTexts={},activeTextTarget='base',composerGeneration=0,mediaGeneration=0,mediaLoading=false;
const composerTiming=createEditorTiming();
let composerBrands;
let postingTimesUI=null;
let plannerImportUI=null;
let archiveDraftsUI=null;let draftBatchUI=null;let draftLabelsUI=null;let draftReplaceUI=null;
let returnDraftsUI=null;
let calendarStatus='all';
let activitySnapshot=null,activityRequest=null;
function refreshCalendarActivity(){
  if(!plannerLoaded||activityRequest===state)return;
  const plan=activityRequest=state;
  activitySnapshot=null;
  const finish=snapshot=>{
    if(activityRequest!==plan||plan!==state||!['calendar','list'].includes(view))return;
    activitySnapshot=snapshot;
    render();
  };
  readJournalSnapshot(plan).then(finish,()=>finish({plannerState:plan,errors:['Verlauf']}));
}
let queueStatus='planned';
let queueMode='plan', journalFilter='all', journalRequest=0;
let deliveryCheck=null;
let journal={phase:'idle',manual:[],meta:[],errors:[]};
const manualPublications=createManualPublicationClient();
let queueSwapUI=null;
let dateShiftUI=null;
let queuePriorityUI=null;
let queueReflowUI=null;
let queueCalendarReturnDay=null;
let queuePanel=null,workspaceUI=null,workspaceRestoring=false,workspacePlannerReading=false,composerRestoredWorkspace=false,composerMissingMedia=false,composerLabelState=null;
let savedAltEdit=null;
let imageStudioTarget=null,imageStudioGeneration=0;
let savedImagePicker=null,savedImageTarget=null;
let savedTextPicker=null,savedTextTarget=null,postTemplatePicker=null;
let splitPreview=null,splitToken=0,splitPending=false,splitNeedsReload=false,composerSavedRevision=null;
const composerFileDrop=installComposerFileDrop({dialog:$('#composer'),indicator:$('#composer-file-drop'),count:()=>composerImages.length,readBatch:readMediaBatch,status:$('#composer-file-drop-error'),canAccept:()=>(typeof composerChannelMedia==='undefined'||!composerChannelMedia)&&(typeof channelMediaUI==='undefined'||!channelMediaUI?.isOpen)&&!saving&&!mediaLoading&&!savedAltEdit&&!workspaceRestoring&&!workspacePlannerReading&&!splitPending&&!splitNeedsReload});
const imageStudio=createImageStudio({isBusy:()=>saving||mediaLoading,onApply:applyEditedImage,carousel:{snapshot:imageStudioSnapshot,select:selectStudioImage},fallbackFocus:()=>{if($('#composer').open)($('#media-alt')||$('#add-media')).focus();}});
let videoTailTarget=null;
const videoTailEditor=createVideoTailEditor({onApply:applyVideoTail,onBusy:busy=>{mediaLoading=busy;updateSaveAvailability();updateDraftSplitAvailability();}});

const batchReturn=config.enableHostedProviderCallbacks===true?captureBatchConnection(window):null;
let queueReturn=null;
let returningToQueue=config.enableHostedProviderCallbacks===true
  ?consumeQueueLogin(window,location.origin,Date.now(),ref=>{
    queueReturn=createQueueLoginRetry(window,ref,{
      current:selection=>view==='connections'&&plannerLoaded&&!store.mutationRequiresReload&&
        queuedReturnProvider(state,selection)===selection.provider,
      onClear:()=>$('#queue-login-return')?.remove()
    });
  }):null;
// Consume both tab hints before Connections removes the provider callback.
// A saved variant always takes precedence over the standalone editor.
const returnToBluesky=config.enableHostedProviderCallbacks===true&&consumeBlueskyLogin(window,location.origin)&&!returningToQueue;
if(returningToQueue){
  // Never move someone out of an action they started during a slow account check.
  const listeners=new AbortController();
  const cancel=()=>{returningToQueue=null;listeners.abort();};
  for(const name of ['pagehide','hashchange','pointerdown','keydown','visibilitychange']){
    window.addEventListener(name,cancel,{capture:true,signal:listeners.signal});
  }
}
const connectionsPanel=createConnectionsPanel({
  container:document.querySelector('#connections-panel'),queueReturn,
  siteOrigin:config.enableHostedProviderCallbacks===true?window.location.origin:null
});
if(returnToBluesky)location.replace('/bluesky-publish.html');
const deliveryWatch=createDeliveryWatch(()=>openHomeTask({kind:'journal'}));
const homeActions=createHomeActions({
  siteOrigin:config.enableHostedProviderCallbacks===true?window.location.origin:null,
  readJournal:readJournalSnapshot,onOpen:openHomeTask
});
let loginTab=null;
const composerLogin=createComposerLogin({
  button:$('#composer-login'),label:$('#composer-login-label'),xNote:$('#composer-x-note'),onSelect:connectFromComposer
});
const composerAccounts=createComposerAccounts({
  root:$('#composer-channels'),bulk:$('#add-ready-channels'),preview:$('#preview-account-label'),
  siteOrigin:config.enableHostedProviderCallbacks===true?location.origin:null,
  allowed:id=>plannerLoaded&&state.channels.some(channel=>channel.id===id&&channel.enabled!==false),
  lockedSelection(){
    const timing=composerTiming.snapshot;
    if(!composerChannelMedia&&!timing.scheduleBinding)return null;
    // Only the saved, intentionally locked set is eligible for a review.
    if(saving||timing.needsReplan||composerRestoredWorkspace||composerSavedRevision!==state.revision||
       store.mutationRequiresReload||channelMediaFenced)return [];
    const post=state.posts.find(item=>item.id===editingId);
    if(!post||JSON.stringify(post.channelMediaItems??null)!==JSON.stringify(composerChannelMedia)||
       JSON.stringify(post.scheduleBinding??null)!==JSON.stringify(timing.scheduleBinding??null))return [];
    return post.channels;
  },
  onStatusChange(){if($('#composer').open&&!saving)updateDeliveryAction(editorPost().channels);},
  onSelect:inputs=>{
    const timing=composerTiming.snapshot;
    if(!$('#composer').open||saving||workspaceRestoring||workspacePlannerReading||mediaLoading||
       composerChannelMedia||timing.scheduleBinding||timing.needsReplan||
       document.querySelector('dialog[open]:not(#composer)'))return;
    for(const input of inputs)input.checked=true;
    renderVariantTabs();
    renderPreview();
    inputs[0].focus({preventScroll:true});
    $('#variant-announcement').textContent=inputs.length===1?'Ein Kanal hinzugefügt.':inputs.length+' Kanäle hinzugefügt.';
  }
});
let ideaReuseUI=null,ideaReuseNavigation=0;
let editingIdeaId=null,initialIdeaEditor='',ideaReturnFocus=null,ideaTag='',postTag='',composerIdeaFingerprint=null;
const disabledDuringCommit=new Map();
function updateSaveAvailability(){
  for(const selector of ['#save-draft','#schedule-post','#review-delivery','#composer-login']){
    const button=$(selector);
    if(button)button.disabled=saving||mediaLoading||!!savedAltEdit;
  }
  if(typeof composerAccounts!=='undefined')composerAccounts?.updateSelection();
  if(typeof updateVariantMedia==='function')updateVariantMedia();
}
function setComposerBusy(busy){if(busy){savedTextPicker?.close({restoreFocus:false});postTemplatePicker?.close({restoreFocus:false});}if($('#workspace-status'))$('#workspace-status').inert=busy;const form=$('#composer-form');form.setAttribute('aria-busy',String(busy));if(busy){for(const control of $$('#composer-form button, #composer-form input, #composer-form textarea, #composer-form select')){disabledDuringCommit.set(control,control.disabled);control.disabled=true;}}else{for(const [control,disabled] of disabledDuringCommit)control.disabled=disabled;disabledDuringCommit.clear();updateSaveAvailability();}}
function currentZone(){return state?.settings?.timezone||config.timezone||defaultTimeZone()}
function cover(post,extra='',playable=false){const items=post.channelMediaItems?.[typeof channel!=='undefined'&&channel!=='all'?channel:(post.calendarChannels??post.channels)?.[0]]||post.mediaItems||[],first=items[0];const src=mediaSource(first);if(src&&isVideoMedia(first)&&!playable&&extra==='agenda-cover')return `<div class="cover agenda-cover agenda-video" data-poster-src="${esc(src)}" role="img" aria-label="${esc(first.alt||first.name)}" title="Video · ${esc(first.name)}">${icon('video')}</div>`;if(src&&isVideoMedia(first)&&!playable)return `<div class="cover ${extra}" data-poster-src="${esc(src)}" role="img" aria-label="${esc(first.alt||first.name)}"><span class="video-card-label">▶ Video · ${esc(first.name)}</span></div>`;if(src&&isVideoMedia(first))return `<div class="cover ${extra}"><video class="cover-image" src="${esc(src)}" controls playsinline preload="metadata" aria-label="${esc(first.alt||first.name)}"></video></div>`;if(src)return `<div class="cover ${extra}"><img class="cover-image" src="${esc(src)}" alt="${esc(first.alt)}" loading="lazy">${items.length>1?`<span class="media-count">${items.length} Bilder</span>`:''}</div>`;return post.cover&&!post.channelMediaItems?`<div class="cover cover-${post.cover} ${extra}" role="img" aria-label="Abstrakte Demo-Illustration"></div>`:''}
function scheduleNeedsReview(post){return !!post.scheduleBinding&&inspectScheduleBinding(post,state.channels).state==='needs_review';}
function badge(post){const status=planningStatus(post,{needsReview:scheduleNeedsReview(post)});return `<span class="status ${status.kind}" title="Planungsstatus · kein Veröffentlichungsnachweis">${status.label}</span>`}
function shownTime(post){return post.calendarTime||calendarTime(post,currentZone())}
function calendarContext(post){const t=shownTime(post);return t&&t.sourceZone!==currentZone()?`<span class="calendar-source-time">Original: ${esc(t.sourceLocal.slice(0,10))} · ${esc(t.sourceLocal.slice(11))} ${esc(t.sourceZone)}</span>`:''}
function renderCalendarSummary(visiblePosts){
  const canShift=visiblePosts.filter(post=>post.status!=='activity'&&!dateShiftProblem(post)&&
    state.channels.some(item=>item.id===post.channels[0]&&item.enabled)).length>=2;
  return activitySummary(visiblePosts,activitySnapshot,canShift);
}
function downloadCalendar(){
  if(!plannerLoaded||!['calendar','list'].includes(view))return;
  const {text,count,skipped}=createCalendarFile(periodPosts(relevantPosts()));
  if(!count){notify('Keine exportierbaren Termine.');return;}
  const url=URL.createObjectURL(new Blob([text],{type:'text/calendar;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=`takt-kalender-${dateKey(visiblePeriod().start)}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  const tools=$('#workspace-tools');
  tools.open=false;
  tools.querySelector('summary').focus();
  const label=count===1?'1 Termin':`${count} Termine`;
  notify(`${label} exportiert.${skipped?` ${skipped} ohne eindeutigen Zeitpunkt ausgelassen.`:''}`);
}
function postLabelDescription(post){return `${scheduleNeedsReview(post)?', Termin prüfen':''}${post.tags?.length?`, Labels: ${post.tags.join(', ')}`:''}`}
function postLabels(post){const tags=post.tags||[];return tags.length?`<span class="post-labels" aria-label="Redaktionelle Labels: ${esc(tags.join(', '))}">${tags.slice(0,2).map(tag=>`<span title="${esc(tag)}">${esc(tag)}</span>`).join('')}${tags.length>2?`<span>+${tags.length-2}</span>`:''}</span>`:''}
function proposalCard(post){
  const names=post.channels.map(id=>CHANNELS.find(c=>c.id===id)?.name).join(' · ');
  return `<button type="button" data-proposal="${esc(post.id)}"><small>${esc(post.calendarTime.local.slice(11,16))} · Entwurf</small>
    <strong>${esc(post.title||displayTitle(post))}</strong><small>${esc(names)}</small></button>`;
}
function postCard(post,occurrence=null,editedAt=null){
  if(post.suggested)return proposalCard(post);
  if(post.status==='activity')return renderActivity(post);
  const draft=post.status==='draft',original=draft&&isPreservedOriginalCopy(post.id),title=draft&&post.title?.trim();
  const clock=draft?'':shownTime(post)?.local.slice(11,16);
  const updated=draft&&editedAt?.format&&Number.isFinite(Date.parse(post.updatedAt))
    ?editedAt.format(new Date(post.updatedAt)):'';
  const content=post.calendarText??(channel==='all'?post.text:effectiveText(post,channel));
  const variants=post.calendarChannels?post.calendarChannels.filter(id=>hasTextVariant(post,id)).length:variantCount(post);
  const preview=content||(!title?(post.calendarTitle??displayTitle(post)):'');
  return `${view==='calendar'?'<div class="calendar-post-wrap">':''}<button class="post-card" data-post-id="${esc(post.id)}" ${typeof occurrence==='string'?`data-draft-occurrence="${esc(occurrence)}" `:''}${view==='calendar'?`draggable="true" data-calendar-post="${esc(post.id)}"`: ''} aria-label="${title?esc(title)+', ':''}${original?'Original-Entwurf, ':''}${esc((post.calendarTitle??displayTitle(post)))}, ${draft?'Entwurf'+(updated?', bearbeitet '+esc(updated):''):`geplant ${esc(clock)} Uhr, ${esc(currentZone())}`}${esc(postLabelDescription(post))}">
    <div class="post-card-head">
      <span class="post-time" title="${draft?'Zuletzt bearbeitet · ':''}${esc(currentZone())}">${icon(draft?'edit':'clock')}${updated?`<time datetime="${esc(post.updatedAt)}">${esc(updated)}</time>`:draft?'Entwurf':esc(clock)}</span>
      ${post.status==='draft'&&!post.channels.length?'<span class="draft-continue">Ohne Kanal</span>':stack(post.calendarChannels??post.channels)}
    </div>
    ${cover(post)}${title?`<strong class="post-card-title">${esc(title)}</strong>`:''}${original?'<span class="original-draft-badge">Original-Entwurf</span>':''}
    ${preview?`<p class="post-card-text">${esc(preview)}</p>`:''}${calendarContext(post)}${postLabels(post)}
    <div class="post-card-footer">
      ${draft?'':badge(post)}
      ${variants?`<span class="variant-count" title="${variants} individuelle Kanaltexte">${icon('layers')}${variants}</span>`:''}
      ${draft?`<span class="draft-continue">${icon('edit')} Bearbeiten</span>`:''}
    </div>
  </button>${view==='calendar'?`<button type="button" class="calendar-reschedule" data-reschedule-post="${esc(post.id)}" aria-label="${esc((post.calendarTitle??displayTitle(post)))} verschieben">Verschieben</button></div>`:''}`
}
function relevantPosts(){
  if(view==='calendar'&&query&&queueCalendarReturnDay&&['all','planned','past','review'].includes(calendarStatus)){
    return channelQueue(state,{channel,query,tag:postTag,status:calendarStatus,journal}).rows;
  }
  return calendarPosts(filterPosts(state.posts,{channel,query,tag:postTag,status:view==='drafts'?'draft':'scheduled'}),currentZone()).filter(p=>view==='drafts'||calendarStatus==='all'||planningStatus(p,{needsReview:scheduleNeedsReview(p)}).kind===calendarStatus);
}
function visiblePeriod(){if(range==='day')return {start:anchor,end:anchor};if(range==='month'){const start=new Date(anchor.getFullYear(),anchor.getMonth(),1);return {start,end:new Date(anchor.getFullYear(),anchor.getMonth()+1,0)}}return {start:startOfWeek(anchor),end:addDays(startOfWeek(anchor),6)}}
function periodPosts(posts){const p=visiblePeriod();return posts.filter(x=>x.calendarTime&&x.calendarTime.local.slice(0,10)>=dateKey(p.start)&&x.calendarTime.local.slice(0,10)<=dateKey(p.end))}
function emptyState(title,action='new-post',label='Beitrag erstellen'){
  const art=view==='calendar'||view==='list'?'calendar':'flow';
  const filtered=action?.startsWith('clear-');
  if(view==='archive'&&!filtered&&!action)return `<div class="empty-state"><span class="archive-empty-icon" aria-hidden="true">${icon('archive')}</span><p class="empty-state-label">${esc(title)}</p><button type="button" class="button subtle" data-view="backlog">${icon('layers')}Inhalte öffnen</button></div>`;
  return `<div class="empty-state">${filtered?`<div class="empty-icon" aria-hidden="true">${icon('search')}</div>`:`<span class="takt-art takt-art--${art}" aria-hidden="true"></span>`}<p class="empty-state-label">${esc(title)}</p>${action?`<button type="button" class="button ${filtered?'subtle':'primary'}" data-action="${esc(action)}">${icon(filtered?"x":"plus")}${esc(label)}</button>`:''}</div>`;
}
function renderWeek(posts,slots=[]){
  const start=startOfWeek(anchor);
  const today=dateKey(zonedNow(currentZone()));
  const columns=Array.from({length:7},(_,i)=>{
    const day=addDays(start,i),key=dateKey(day);
    const isToday=key===today;
    const entries=posts.filter(p=>p.calendarTime?.local.startsWith(key));
    const offered=slots.filter(slot=>slot.candidate.local.startsWith(key));
    return `<section class="day-column ${i>4?'weekend':''} ${isToday?'is-today':''}" aria-label="${dateLabel(day,{weekday:'long',day:'numeric',month:'long'})}" data-calendar-day="${key}">
      <div class="day-heading">
        <button type="button" class="day-date" data-open-day="${key}" aria-label="${dateLabel(day,{weekday:'long',day:'numeric',month:'long'})} öffnen"${isToday?' aria-current="date"':''}><span class="day-name">${days[i].slice(0,2)}</span><span class="day-number">${day.getDate()}</span></button>
        ${key<today?'':`<button type="button" class="icon-button day-create" data-new-date="${key}" aria-label="Beitrag für ${dateLabel(day,{day:'numeric',month:'long'})} erstellen">${icon('plus')}</button>`}
      </div>
      <div class="day-cards">${offered.length?renderCalendarEntries(entries,offered,postCard,renderSlotButton):entries.map(postCard).join('')}</div>
    </section>`;
  }).join('');
  return `<div class="week-grid desktop-week">${columns}</div><div class="mobile-agenda">${renderMobileWeek(periodPosts(posts),start,slots)}</div>`;
}
function renderMobileWeek(posts,start,slots=[]){
  const today=dateKey(zonedNow(currentZone()));
  return Array.from({length:7},(_,i)=>{
    const day=addDays(start,i),key=dateKey(day);
    const entries=posts.filter(p=>p.calendarTime?.local.startsWith(key));
    const offered=slots.filter(slot=>slot.candidate.local.startsWith(key));
    return `<section class="mobile-plan-day">
      <div class="mobile-plan-heading">
        <h3><button type="button" data-open-day="${key}"${key===today?' aria-current="date"':''}>${dateLabel(day,{weekday:'short',day:'numeric',month:'short'})}${key===today?' <span>Heute</span>':''}</button></h3>
        ${key<today?'':`<button type="button" class="icon-button" data-new-date="${key}" aria-label="Beitrag für ${dateLabel(day,{day:'numeric',month:'long'})} erstellen">${icon('plus')}</button>`}
      </div>
      ${offered.length?renderCalendarEntries(entries,offered,postCard,renderSlotButton):entries.map(postCard).join('')}
    </section>`;
  }).join('');
}
function renderMonth(posts){
  const monthStart=new Date(anchor.getFullYear(),anchor.getMonth(),1),start=startOfWeek(monthStart);
  const monthEnd=new Date(anchor.getFullYear(),anchor.getMonth()+1,0);
  const cells=Math.ceil((((monthStart.getDay()+6)%7)+monthEnd.getDate())/7)*7;
  const today=dateKey(zonedNow(currentZone()));
  const headings=days.map(d=>`<div class="month-weekday">${d.slice(0,2)}</div>`).join('');
  const byDay=new Map();
  for(const post of posts){
    const key=post.calendarTime?.local.slice(0,10);
    if(!key)continue;
    if(!byDay.has(key))byDay.set(key,[]);
    byDay.get(key).push(post);
  }
  const compact=[];
  const grid=Array.from({length:cells},(_,i)=>{
    const day=addDays(start,i),key=dateKey(day),entries=byDay.get(key)||[];
    const outside=day.getMonth()!==anchor.getMonth(),label=dateLabel(day,{day:'numeric',month:'long'});
    const total=entries.length;
    const hint=total?` · ${total} ${total===1?'Eintrag':'Einträge'}`:'';
    const dayAction=`data-open-day="${key}" aria-label="${label} öffnen${hint}"${key===today?' aria-current="date"':''}`;
    compact.push(outside?'<span aria-hidden="true"></span>':
      `<button type="button" class="month-tap" ${dayAction}>${day.getDate()}${total?'<i aria-hidden="true"></i>':''}</button>`);
    return `<section class="month-cell ${outside?'muted':''} ${key===today?'is-today':''}" aria-label="${label}" data-calendar-day="${key}">
      <button type="button" class="month-day-number" ${dayAction}>${day.getDate()}</button>
      ${key<today?'':`<button type="button" class="icon-button month-add" data-new-date="${key}" aria-label="Beitrag für ${label} erstellen">${icon('plus')}</button>`}
      ${entries.map(p=>p.suggested?proposalCard(p):p.status==='activity'?renderActivity(p,'month'):`<div class="calendar-post-wrap month-post-wrap"><button class="month-post" draggable="true" data-calendar-post="${esc(p.id)}" data-post-id="${esc(p.id)}" aria-label="${esc(p.calendarTitle??displayTitle(p))}, ${esc(p.calendarTime.local.slice(11,16))} Uhr ${esc(currentZone())}, ${planningStatus(p,{needsReview:scheduleNeedsReview(p)}).label}${esc(postLabelDescription(p))}" title="${esc(p.calendarTitle??displayTitle(p))} · ${planningStatus(p,{needsReview:scheduleNeedsReview(p)}).label}">${scheduleNeedsReview(p)?'<span class="schedule-review-badge" aria-label="Termin prüfen">!</span>':''}${platform((p.calendarChannels??p.channels)[0],'tiny')}<span>${esc(p.calendarTime.local.slice(11,16))} ${esc(p.calendarTitle??displayTitle(p))}</span></button><button type="button" class="calendar-reschedule" data-reschedule-post="${esc(p.id)}" aria-label="${esc(p.calendarTitle??displayTitle(p))} verschieben">Verschieben</button></div>`).join('')}
    </section>`;
  }).join('');
  const agenda=periodPosts(posts);
  return `<div class="desktop-month"><div class="month-grid" aria-label="Monatsübersicht">${headings}${grid}</div></div>
    <div class="mobile-month">
      <div class="month-touch-grid" role="group" aria-label="Monatsübersicht">${headings}${compact.join('')}</div>
      ${agenda.length?renderAgenda(agenda):'<p class="archive-empty">Keine Einträge im Monat</p>'}
    </div>`;
}
function renderAgenda(posts,{renderDelivery=()=>''}={}){
  const isQueue=view==='queue';
  const isCalendar=view==='calendar';
  if(!posts.length){
    const filtered=query||channel!=='all'||postTag!==''||((isCalendar||view==='list')&&calendarStatus!=='all');
    return emptyState(filtered?'Keine passenden Beiträge':'Keine geplanten Beiträge',
      filtered?'clear-filters':'new-post',filtered?'Filter zurücksetzen':'Beitrag erstellen');
  }
  const grouped=new Map();
  for(const post of posts){
    const day=post.calendarTime.local.slice(0,10);
    if(!grouped.has(day))grouped.set(day,[]);
    grouped.get(day).push(post);
  }
  return `<div class="agenda-list">${[...grouped].map(([key,entries])=>{
    const date=new Date(`${key}T12:00`);
    const dayLabel=dateLabel(date,{weekday:'long',day:'numeric',month:'long',...(isQueue?{year:'numeric'}:{})});
    const dayTitle=view==='list'
      ?`<button type="button" class="agenda-open-day" data-open-day="${esc(key)}" aria-label="${esc(dayLabel)} im Kalender öffnen">${icon('calendar')}${esc(dayLabel)}${icon('chevron-right')}</button>`
      :esc(dayLabel);
    const heading=`<h3 class="agenda-day">${dayTitle}<span>${entries.length} ${entries.length===1?'Beitrag':'Beiträge'}</span></h3>`;
    const jump=isQueue&&queueCalendarDay(key)?`<button type="button" class="button subtle queue-calendar-jump" data-action="queue-calendar" data-queue-day="${esc(key)}" aria-label="${esc(dateLabel(date,{day:'numeric',month:'long',year:'numeric'}))} im Kalender öffnen">${icon('calendar')}Im Kalender</button>`:'';
    const rows=entries.map(post=>{
      if(post.suggested)return proposalCard(post);
      if(post.status==='activity')return renderActivity(post,'list');
      const delivery=isQueue?renderDelivery(post):'';
      const names=delivery?'':(post.calendarChannels??post.channels).map(id=>CHANNELS.find(c=>c.id===id)?.name).filter(Boolean).join(' · ');
      const context=names;
      const descriptionId=esc('planning-hint-'+post.id);
      const time=post.calendarTime.local.slice(11,16);
      const title=(isQueue&&post.title?.trim())||post.calendarTitle||displayTitle(post);
      const editor=`<button class="agenda-post" data-post-id="${esc(post.id)}" ${isQueue?`aria-describedby="${descriptionId}"`:''} aria-label="${esc(title)}, ${esc(time)} Uhr, ${esc(currentZone())}${esc(postLabelDescription(post))}"><span class="agenda-time">${esc(time)}</span>${cover(post,'agenda-cover')}<div class="agenda-body"><strong>${esc(title)}</strong>${context?`<p>${esc(context)}</p>`:''}${calendarContext(post)}${postLabels(post)}${isQueue?renderPlanningHint(post,state.channels,{compact:true}):''}</div>${delivery?'':stack(post.calendarChannels??post.channels)}${badge(post)}${icon('chevron-right')}</button>`;
      if(isQueue){
        const priority=queuePriorityAvailable(state,post,channel)?`<button type="button" class="button subtle queue-priority-action" data-queue-priority="${esc(post.id)}" aria-label="${esc(title)} priorisieren">Priorisieren</button>`:'';
        if(!delivery&&!priority)return editor;
        const actions=delivery?renderQueueDeliveryGroup(post,delivery):'';
        return `<article class="queue-planned-card">${editor}<div class="queue-planned-actions">${actions}${priority}</div></article>`;
      }
      if(!isCalendar)return editor;
      return `<div class="calendar-post-wrap">${editor}<button type="button" class="calendar-reschedule" data-reschedule-post="${esc(post.id)}" aria-label="${esc(title)} verschieben">Verschieben</button></div>`;
    }).join('');
    return (isQueue?`<div class="queue-day-heading">${heading}${jump}</div>`:heading)+rows;
  }).join('')}</div>`;
}
function ideaEditorSnapshot(){return JSON.stringify({title:$('#idea-title').value,text:$('#idea-text').value,tags:$('#idea-tags').value})}
function setIdeaBusy(busy){$('#idea-form').setAttribute('aria-busy',String(busy));for(const control of $$('#idea-form button, #idea-form input, #idea-form textarea'))control.disabled=busy;}
function openIdea(id=null){
  if(saving)return;const idea=id?state.posts.find(p=>p.id===id&&p.status==='idea'):null;if(id&&!idea)return;
  ideaReturnFocus=document.activeElement;editingIdeaId=id;$('#idea-dialog-title').textContent=idea?'Idee bearbeiten':'Idee festhalten';$('#delete-idea').hidden=!idea;
  $('#idea-title').value=idea?.title||'';$('#idea-text').value=idea?.text||'';$('#idea-tags').value=formatIdeaTags(idea?.tags||[]);$('#idea-errors').hidden=true;
  initialIdeaEditor=ideaEditorSnapshot();
  $('#idea-dialog').showModal();
  $('#idea-title').focus();
}
function closeIdea(){if($('#info-dialog').open)$('#info-dialog').close();$('#idea-dialog').close();editingIdeaId=null;if(ideaReturnFocus?.isConnected)ideaReturnFocus.focus();else $('#main').focus();}
function askDiscardIdea(){
  if(saving)return;if(ideaEditorSnapshot()===initialIdeaEditor){closeIdea();return;}
  showInfo('Idee schließen?',`<p>Deine letzten Änderungen sind noch nicht gespeichert.</p><div class="settings-actions"><button class="button subtle" data-action="close-info">Weiter schreiben</button><button class="button primary" data-action="discard-idea">Änderungen verwerfen</button></div>`);
}
async function saveIdea(prepare=false){
  if(saving)return;const previous=state.posts.find(p=>p.id===editingIdeaId);if(previous&&previous.status!=='idea')return;
  let initial;try{initial=JSON.parse(initialIdeaEditor)}catch{initial={}}
  const sameTitle=previous&&$('#idea-title').value===initial.title,sameTags=previous&&$('#idea-tags').value===initial.tags,sameText=previous&&$('#idea-text').value===initial.text;
  let tags;try{tags=sameTags?[...previous.tags]:parseIdeaTags($('#idea-tags').value)}catch(error){$('#idea-errors').hidden=false;$('#idea-errors').textContent=error.message;return;}
  const now=new Date().toISOString();let idea;try{const content={text:sameText?previous.text:$('#idea-text').value};if(!sameTitle)content.title=$('#idea-title').value;if(!sameTags)content.tags=tags;idea=previous?updateIdea(previous,content,{now}):createIdea({...content,id:crypto.randomUUID(),timezone:currentZone(),now});}catch(error){$('#idea-errors').hidden=false;$('#idea-errors').textContent=error.message;return;}

  idea={...idea,scheduledInstant:null,scheduleBinding:null};
  const errors=validateIdea(idea);if(errors.length){$('#idea-errors').hidden=false;$('#idea-errors').textContent=errors.join(' ');$('#idea-errors').scrollIntoView({block:'nearest'});return;}
  const submitted=ideaEditorSnapshot();saving=true;setIdeaBusy(true);let success=false;
  try{success=await persist({...state,posts:[...state.posts.filter(p=>p.id!==idea.id),idea]});}finally{saving=false;setIdeaBusy(false);}
  if(!success)return;
  if(ideaEditorSnapshot()!==submitted){editingIdeaId=idea.id;initialIdeaEditor=submitted;notify('Die gesendete Idee wurde gespeichert. Neuere Änderungen sind noch offen.');return;}
  closeIdea();view='ideas';query='';ideaTag='';$('#search').value='';render();if(prepare)beginIdeaPost(idea.id);else notify('Idee gespeichert.');
}
async function deleteIdea(){
  if(saving)return;const idea=state.posts.find(p=>p.id===editingIdeaId&&p.status==='idea');if(!idea)return;
  const deletingEditor=ideaEditorSnapshot();
  $('#info-dialog').close();saving=true;setIdeaBusy(true);let success=false;
  try{success=await persist({...state,posts:state.posts.filter(p=>p.id!==idea.id)});}finally{saving=false;setIdeaBusy(false);}
  if(success){
    if(ideaEditorSnapshot()!==deletingEditor){
      // The source was deleted, but late input is a new unsaved idea. No prior
      // snapshot can make these fields safe to discard, even after an undo edit.
      editingIdeaId=null;initialIdeaEditor='';$('#delete-idea').hidden=true;$('#idea-dialog-title').textContent='Idee festhalten';
      const message='Die gespeicherte Idee wurde gelöscht. Neuere Eingaben bleiben als noch ungespeicherte neue Idee geöffnet.';
      notify(message);const notice=$('#idea-errors');notice.textContent=message;notice.hidden=false;notice.focus();return;
    }
    closeIdea();notify('Idee gelöscht.',()=>restoreDeletedPost(idea));
  }
}
function showDeletedRecovery(post){
  showInfo('Wiederherstellung nicht gespeichert',`<p>Die gelöschte Fassung konnte nicht zurückgespeichert werden. Sichere den Inhalt unten, bevor du die Planung neu lädst. Es wurde nichts automatisch überschrieben.</p><label for="deleted-recovery">Gelöschte Fassung zum Kopieren</label><textarea id="deleted-recovery" class="deleted-recovery" readonly rows="10">${esc(JSON.stringify(post,null,2))}</textarea><p class="field-hint">Enthält Texte, Labels, Termine und Medienverweise. Kein vollständiges Medienbackup oder dauerhafter Papierkorb.</p>`);
}
async function restoreDeletedPost(post){
  if(saving){showDeletedRecovery(post);return;}
  if(state.posts.some(current=>current.id===post.id)){showDeletedRecovery(post);return;}
  saving=true;let success=false;
  try{success=await persist({...state,posts:[...state.posts,post]});}finally{saving=false;}
  if(success)notify(post.status==='idea'?'Idee wiederhergestellt.':'Beitrag wiederhergestellt.');else showDeletedRecovery(post);
}

function beginIdeaPost(id){
  if(saving)return;const idea=state.posts.find(p=>p.id===id&&p.status==='idea');if(!idea)return;
  openComposer(id,null,true);
}
function renderIdeas(){
  const all=state.posts.filter(p=>p.status==='idea');const labels=[...new Set(all.flatMap(p=>p.tags))].sort((a,b)=>a.localeCompare(b,'de'));
  if(ideaTag!==''&&!labels.includes(ideaTag))ideaTag='';
  const ideas=filterIdeas(all,{query,tag:ideaTag});
  const toolbar=`<label class="idea-label-filter"><span class="sr-only">Ideen nach Label filtern</span><select id="idea-label-filter"><option value="">Alle Labels</option>${labels.map(tag=>`<option value="${esc(JSON.stringify(tag))}" ${tag===ideaTag?'selected':''}>${esc(tag)}</option>`).join('')}</select></label>`;
  if(!ideas.length)return toolbar+emptyState(query||ideaTag!==''?'Keine passenden Ideen':'Noch keine Ideen.',query||ideaTag!==''?'clear-idea-filters':'new-idea',query||ideaTag!==''?'Filter zurücksetzen':'Erste Idee festhalten');
  const atLimit=state.posts.length>=plannerLimits.posts;
  const copyTitle=atLimit?'Aktive Planung voll. Bitte Beiträge archivieren.':'Als neuen Entwurf verwenden';
  return toolbar+`<div class="ideas-grid">${ideas.map(idea=>{
    const title=ideaTitle(idea), text=idea.text.trim(), firstLine=text.split('\n',1)[0];
    const preview=firstLine.trim()===title?text.slice(firstLine.length).trim():text;
    return `<article class="idea-card">
      <button class="idea-card-main" data-idea-id="${esc(idea.id)}" aria-label="Idee bearbeiten: ${esc(title)}">
        <span class="idea-card-meta">${dateLabel(new Date(idea.updatedAt),{day:'numeric',month:'short'})}</span>
        <h3>${esc(title)}</h3>${preview?`<p>${esc(preview)}</p>`:''}
      </button>
      ${idea.tags.length?`<div class="idea-labels" aria-label="Labels">${idea.tags.map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:''}
      <div class="idea-card-footer">
        <button class="button subtle" data-prepare-idea="${esc(idea.id)}">${icon('file')}Als Beitrag vorbereiten</button><button type="button" class="button subtle" data-reuse-idea="${esc(idea.id)}" ${ideaReuseUI?.available()?'':'disabled'} title="${copyTitle}" aria-label="Als neuen Entwurf verwenden">${icon('copy')}</button>
        <a class="icon-button" href="./studio.html?idea=${esc(encodeURIComponent(idea.id))}" aria-label="Short aus dieser Idee erstellen" title="Short aus Idee">${icon("sparkles")}</a>
      </div>
    </article>`;
  }).join('')}</div>`;
}

function renderPostLabelFilter(){
  const paged=view==='archive'&&Number.isSafeInteger(store.archiveCount);
  const labels=paged?(archiveBrowser.page?.tags??(postTag?[postTag]:[])):postLabelOptions(state.posts);
  if(postTag!==''&&!labels.includes(postTag)&&!paged)postTag='';
  $('#post-label-filter-wrap').hidden=['ideas','connections'].includes(view);
  $('#post-label-filter').innerHTML='<option value="">Alle Labels</option>'+labels.map(tag=>`<option value="${esc(JSON.stringify(tag))}" ${tag===postTag?'selected':''}>${esc(tag)}</option>`).join('');
}
function renderPlanningChannelControls(){
  $('#channel-filter').innerHTML='<option value="all">Alle Kanäle</option>'+CHANNELS.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('#channel-filter').value=channel;$('#planning-channel-count').textContent=String(CHANNELS.length);
}
function render(){
  queuePriorityUI?.checkState();
  queueReflowUI?.checkState();
  dateShiftUI?.checkState();
  queueSwapUI?.checkState();
  returnDraftsUI?.checkState();
  draftLabelsUI?.checkState();
  draftReplaceUI?.checkState();
  archiveDraftsUI?.checkState();
  const series=typeof store!=='undefined'&&typeof store.previewDraftSeries==='function'&&plannerLoaded&&!localFallback?seriesButton():'';
  const draftFocus=view==='drafts'&&document.activeElement?.dataset?.draftOccurrence?document.activeElement:null;
  const planningRenderedAt=String(Date.now());
  const expandedActions=new Set($$('details[data-ui-actions][open]').map(el=>el.dataset.uiActions));
  if(document.body.dataset.plannerView==='archive'&&view!=='archive')archiveBrowser.hide();
  if(document.body.dataset.plannerView==='home'&&view!=='home'){homeActions.hide();deliveryWatch.hide();}
  document.body.dataset.plannerView=view;
  document.body.dataset.editorialView=['ideas','drafts'].includes(view)?view:'';
  $('#idea-label-filter-wrap').hidden=view!=='ideas';
  $('#draft-grouping-wrap').hidden=view!=='drafts';$('#draft-grouping').value=draftGrouping;$('#draft-grouping-status').hidden=view!=='drafts'||draftGrouping!=='labels';
  history.replaceState(null,'',`#${view}`);
  const connections=view==='connections';
  const calendarView=view==='calendar'||view==='list';
  if(calendarView)refreshCalendarActivity();
  else activityRequest=activitySnapshot=null;
  const calendarFill=$('#fill-calendar-slots');
  if(calendarFill)calendarFill.hidden=!calendarView||!plannerLoaded||!filterPosts(state.posts,{channel,query,tag:postTag,status:'draft'}).length;
  $('#calendar-status-wrap').hidden=!calendarView;
  $('#planning-filters').hidden=view==='media';
  const searchValue=view==='media'?mediaQuery:query;
  if($('#search').value!==searchValue)$('#search').value=searchValue;
  renderPostLabelFilter();renderPlanningChannelControls();
  $('#ai-plan').hidden=!plannerLoaded||!['home','drafts','calendar','list'].includes(view);
  $('.overview').hidden=true;$('.view-tabs').hidden=!calendarView;$('.view-toolbar').hidden=connections||['home','insights'].includes(view);$('.planner-panel').hidden=connections;$('.create-post').hidden=connections||['media','insights'].includes(view);
  if(connections)connectionsPanel.show();else connectionsPanel.hide();
  const ideas=state.posts.filter(p=>p.status==='idea').length;$('#idea-count').textContent=ideas;$('#idea-count').hidden=ideas===0;
  const drafts=state.posts.filter(p=>p.status==='draft').length;$('#draft-count').textContent=drafts;$('#draft-count').hidden=drafts===0;$('#draft-tab-count').textContent=drafts;$('#draft-stat').textContent=drafts;$('#planned-stat').textContent=state.posts.filter(p=>p.status==='scheduled').length;
  $$('[data-view]').forEach(button=>{const active=button.dataset.view===view||(view==='list'&&button.dataset.view==='calendar'&&!button.classList.contains('view-tab'));button.classList.toggle('active',active);button.setAttribute('aria-current',active?'page':'false')});
  $('#sidebar-channels').innerHTML=state.channels.map(c=>`<button class="channel-row ${channel===c.id?'active':''}" data-channel="${esc(c.id)}" aria-pressed="${channel===c.id}">${platform(c.id)}<strong>${esc(c.name)}</strong></button>`).join('');
  if(view==='ideas'&&ideaTag!==''&&!state.posts.some(p=>p.status==='idea'&&p.tags.includes(ideaTag)))ideaTag='';
  const filterCount=(view==='ideas'?Number(ideaTag!==''):Number(channel!=='all')+Number(postTag!=='')+Number(calendarView&&calendarStatus!=='all'));
  $('#active-filter-count').textContent=String(filterCount);$('#active-filter-count').hidden=filterCount===0;$('#reset-view-filters').hidden=filterCount===0&&!query;$('#reset-view-filters').dataset.action=view==='ideas'?'clear-idea-filters':'clear-filters';
  if(connections){
    $('#page-title').textContent='Verbindungen';
    // A changed account can invalidate both readiness and existing review actions.
    if(journal.phase!=='idle'){journalRequest++;journal={phase:'idle'};}
    return;
  }
  if(view==='home'){
    $('#page-title').textContent='Übersicht';
    $('.create-post').dataset.action='new-post';
    $('.create-post span:last-child').textContent='Beitrag erstellen';
    $('#calendar-toolbar').hidden=true;
    $('#post-filter-summary').hidden=true;
    $('#content').innerHTML=renderHomeOverview(state,new Date(),{available:plannerLoaded,expanded:homeExpanded,icon,series});
    $('#content').dataset.planningRenderedAt=planningRenderedAt;
    if(plannerLoaded&&!localFallback&&config.storageMode==='server'){
      void homeActions.show($('#home-actions'),state);
      if(config.enableHostedProviderCallbacks){
        deliveryWatch.show($('#delivery-watch'),state);
        refreshBriefing();
        const holder=$('#weekly-home'),entry=autopilotStart;
        autopilotStart=null;
        const radarRoot=$('#radar-home');
        const radarAccess={notify,zone:currentZone(),results:changed=>openResults({posts:state.posts,zone:currentZone(),changed})};
        const morning=morningHome($('#morning-home'),{
          reloadReviews:()=>{
            if(view!=='home'||!holder.isConnected)return;
            void showRadarHome(radarRoot,openEditorialPlan,showCampaigns,{...radarAccess,morning,entry:{morning:true}});
            void showWeeklyHome(holder,openEditorialPlan,true);
          },
          zone:currentZone(),channels:state.channels,channel,open:openEditorialPlan,notify,entry:entry?.morning,
          setup:()=>openAIDesk({mode:'settings',source:'',target:null}),
          radar:()=>radarRoot?.querySelector('[data-radar-settings]')?.click(),
          releases:()=>radarRoot?.querySelector('[data-radar-releases]')?.click()
        });
        homeMorning=morning;
        void showRadarHome(radarRoot,openEditorialPlan,showCampaigns,{...radarAccess,entry,morning}).then(()=>{
          if(view==='home'&&holder?.isConnected)void showWeeklyHome(holder,openEditorialPlan,!!entry);
        });
      }
    }
    return;
  }
  if(view==='backlog'){
    $('#page-title').textContent=plannerViews.backlog;
    $('.create-post').dataset.action='new-post';
    $('.create-post span:last-child').textContent='Beitrag erstellen';
    $('#calendar-toolbar').hidden=true;
    $('#post-filter-summary').hidden=true;
    $('#channel-filter-wrap').hidden=false;
    $('#search').placeholder='Inhalte durchsuchen';
    $('#search').setAttribute('aria-label','Inhaltsübersicht durchsuchen');
    $('#content').innerHTML=renderBacklog(state,{available:plannerLoaded,channel,query,tag:postTag,
      stage:backlogStage,layout:backlogLayout,formatChannel:(id,name)=>`<span>${platform(id,'tiny')}${esc(name)}</span>`});
    return;
  }
  if(view==='media'||view==='insights'){
    $('#page-title').textContent=plannerViews[view];
    $('.create-post').dataset.action='new-post';
    $('.create-post span:last-child').textContent='Beitrag erstellen';
    $('#calendar-toolbar').hidden=true;
    $('#post-filter-summary').hidden=true;
    $('#search').placeholder='Dateiname, Beschreibung oder Beitrag';
    $('#search').setAttribute('aria-label','Medien durchsuchen');
    $('#content').innerHTML=view==='media'
      ?(plannerLoaded?storageSummary(store.usage,'media'):'')+renderMediaLibrary(galleryState(),{available:plannerLoaded,query:mediaQuery,kind:mediaKind})
      :renderPlanningInsights(state,{available:plannerLoaded,days:insightsDays});
    return;
  }
  if(view==='archive'){
    $('#page-title').textContent='Archiv';$('.create-post').hidden=true;
    $('#calendar-toolbar').hidden=true;$('#post-filter-summary').hidden=true;$('#channel-filter-wrap').hidden=false;
    $('#search').placeholder='Archiv durchsuchen';$('#search').setAttribute('aria-label','Archiv durchsuchen');
    if(!plannerLoaded){$('#content').innerHTML='<p class="home-unavailable" role="status">Planung nicht verfügbar.</p>';return;}

    const formatter=new Intl.DateTimeFormat('de-DE',{timeZone:currentZone(),day:'numeric',month:'short',year:'numeric'});
    const archiveCard=post=>{
      const title=post.title?.trim()||displayTitle(post);
      const text=post.text?.trim()||'';
      const firstLine=text.split('\n',1)[0];
      const body=firstLine.trim()===title?text.slice(firstLine.length).trim():text;
      const updated=Number.isFinite(Date.parse(post.updatedAt))?formatter.format(new Date(post.updatedAt)):'';
      return `<article class="post-card archive-card">
        <div class="post-card-head">
          <span class="post-time" title="Zuletzt bearbeitet · ${esc(currentZone())}">${icon('archive')}${esc(updated)}</span>
          ${stack(post.channels)}
        </div>
        ${cover(post)}
        <strong>${esc(title)}</strong>
        ${body?`<p class="post-card-text">${esc(body)}</p>`:''}
        ${postLabels(post)}
        <button type="button" class="button subtle" data-action="copy-archive" data-archive-id="${esc(post.id)}">${icon("copy")}Als neuen Entwurf übernehmen</button>
      </article>`;
    };
    const root=$('#content');
    function list(archived){
      return archived.length?`<div class="draft-grid">${archived.map(archiveCard).join('')}</div>`:
        query||channel!=='all'||postTag!==''?emptyState('Keine passenden Beiträge','clear-filters','Filter zurücksetzen'):emptyState('Archiv leer',null);
    }
    if(Number.isSafeInteger(store.archiveCount)){
      archiveBrowser.show({store,state,channel,query,tag:postTag,root,
        onPage:page=>{
          renderPostLabelFilter();
          root.innerHTML=storageSummary(store.usage,'archive')+archiveNavigation(page)+list(page.posts);
        },
        onError:error=>{
          root.innerHTML='<p role="status" class="archive-empty">'+esc(error?.code==='REVISION_CONFLICT'?'Planung geändert. Bitte neu laden.':'Archiv konnte nicht geladen werden.')+
            ' <button type="button" class="button subtle" data-archive-retry>Erneut versuchen</button></p>';
        }});
    }else{
      const archived=filterPosts(state.posts,{channel,query,tag:postTag,status:'archived'}).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
      root.innerHTML=list(archived);
    }
    return;
  }
  if(view==='queue'){
    $('#page-title').textContent='Queue';
    $('.create-post').dataset.action='new-post';$('.create-post span:last-child').textContent='Beitrag erstellen';
    $('#channel-filter-wrap').hidden=false;$('#search').placeholder='Queue durchsuchen';$('#search').setAttribute('aria-label','Queue durchsuchen');
    $('#calendar-toolbar').hidden=true;$('#post-filter-summary').hidden=true;
    const modeControls=plannerLoaded?renderQueueModes(queueMode):'';
    const queue=queueMode==='journal'&&plannerLoaded
      ?renderPublicationJournal(state,{
        ...(journal.plannerState===state?journal:{phase:'loading'}),
        channel,query,tag:postTag,filter:journalFilter,modeControls
      })
      :renderChannelQueue(state,{channel,query,tag:postTag,status:queueStatus,journal,available:plannerLoaded,renderAgenda,
        renderDelivery:plannerLoaded?currentQueueDeliveryRenderer():undefined,actionsExpanded:expandedActions.has('queue'),modeControls});
    $('#content').innerHTML=queue;
    $('#content').dataset.planningRenderedAt=planningRenderedAt;
    if(plannerLoaded&&journal.plannerState!==state)deliveryCheck=refreshJournal();
    return;
  }
  $('#page-title').textContent=view==='ideas'?'Ideen':view==='drafts'?'Entwürfe':view==='calendar'?'Planung':'Beitragsliste';
  $('.create-post').dataset.action=view==='ideas'?'new-idea':view==='drafts'?'new-draft':'new-post';$('.create-post span:last-child').textContent=view==='ideas'?'Idee festhalten':view==='drafts'?'Entwurf erstellen':'Beitrag erstellen';$('#channel-filter-wrap').hidden=view==='ideas';$('#search').placeholder=view==='ideas'?'Ideen suchen':view==='drafts'?'Entwürfe durchsuchen':'Beiträge suchen';$('#search').setAttribute('aria-label',view==='ideas'?'Ideen durchsuchen':view==='drafts'?'Entwürfe durchsuchen':'Beiträge durchsuchen');
  $('#calendar-status').value=calendarStatus;$('#calendar-toolbar').hidden=['drafts','ideas'].includes(view);$('#channel-filter').value=channel;
  $('#timezone').textContent=currentZone();$('#timezone').title='Alle Kalenderzeiten in dieser Zeitzone. Die ursprünglichen Beitragstermine bleiben erhalten.';
  const p=visiblePeriod();
  const weekStart=p.start.getMonth()===p.end.getMonth()?`${p.start.getDate()}.`:dateLabel(p.start,{day:'numeric',month:'short'});
  $('#period-title').textContent=range==='day'
    ?dateLabel(anchor,{weekday:'short',day:'numeric',month:'short',year:'numeric'})
    :range==='month'?dateLabel(anchor,{month:'long',year:'numeric'})
    :`${weekStart} – ${dateLabel(p.end,{day:'numeric',month:'short',year:'numeric'})}`;
  $$('[data-range]').forEach(b=>{b.classList.toggle('selected',b.dataset.range===range);b.setAttribute('aria-pressed',String(b.dataset.range===range))});
  const plans=relevantPosts();
  const posts=calendarView?calendarActivity(state,activitySnapshot,plans,{
    zone:currentZone(),channel,query,tag:postTag,status:calendarStatus
  }):plans;
  const suggestions=calendarView&&calendarStatus==='all'?filterPosts(state.posts,{channel,query,tag:postTag,status:'draft'})
    .map(p=>({...p,suggested:true,calendarTime:proposalTime(p,currentZone())})).filter(p=>p.calendarTime):[];
  const displayPosts=suggestions.length?[...posts,...suggestions].sort((a,b)=>a.calendarTime.local.localeCompare(b.calendarTime.local)):posts;
  const displayPeriod=calendarView?periodPosts(displayPosts):[];
  const upcoming=suggestions.map(p=>p.calendarTime.local.slice(0,10)).filter(day=>day>dateKey(p.end)).sort()[0];
  const jumpSuggestion=upcoming&&!displayPeriod.some(p=>p.suggested)?
    `<button class="button subtle rp-jump" data-jump-proposal="${esc(upcoming)}">${icon('calendar')}Nächster Entwurf · ${dateLabel(new Date(upcoming+'T12:00'),{day:'numeric',month:'short'})}${icon('arrow-right')}</button>`:'';
  const visiblePosts=calendarView?periodPosts(posts):[];
  const summary=calendarView?renderCalendarSummary(visiblePosts):'';
  const calendarExport=$('#export-calendar');
  if(calendarExport)calendarExport.disabled=!calendarView||!plannerLoaded||!visiblePosts.some(p=>p.status==='scheduled');
  const filtered=!!query||channel!=='all'||postTag!==''||(view!=='drafts'&&calendarStatus!=='all');
  $('#post-filter-summary').hidden=['ideas','connections'].includes(view)||!filtered||(view==='drafts'&&posts.length===0);
  const count=view==='drafts'?posts.length:displayPeriod.length;
  $('#post-filter-result').textContent=`${count} Treffer${postTag!==''?` · ${postTag}`:''}`;
  if(view==='ideas')$('#content').innerHTML=renderIdeas();
  else if(view==='drafts'){
    if(!posts.length){
      $('#content').innerHTML=emptyState(filtered?'Keine passenden Entwürfe':'Noch keine Entwürfe.',
        filtered?'clear-filters':'new-draft',filtered?'Filter zurücksetzen':'Entwurf erstellen');
    }else{
      const editedAt=new Intl.DateTimeFormat('de-DE',{timeZone:currentZone(),day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
      const renderDraft=(post,occurrence)=>`<article class="draft-tile">
        ${postCard(post,occurrence,editedAt)}
        <button type="button" class="tile-preview" data-watch="${esc(post.id)}" aria-label="Vorschau · ${esc(displayTitle(post))}">${icon('eye')} Vorschau</button>
      </article>`;
      const recent=[...posts].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
      const cards=draftGrouping==='labels'?renderDraftGroups(recent,renderDraft):`<div class="draft-grid">${recent.map(renderDraft).join('')}</div>`;
      $('#content').innerHTML=`<div class="draft-section-head"><span>${posts.length} ${posts.length===1?'Entwurf':'Entwürfe'}</span>${series}<details class="ui-disclosure" data-ui-actions="drafts" ${expandedActions.has('drafts')?'open':''}><summary>Mehrere bearbeiten</summary><div class="ui-disclosure-body"><button type="button" class="button subtle" data-action="batch-drafts">${icon("calendar")}Entwürfe einplanen</button><button type="button" class="button subtle" data-action="replace-drafts">${icon("edit")}Text ersetzen</button><button type="button" class="button subtle" data-action="label-drafts">${icon("tag")}Labels bearbeiten</button><button type="button" class="button subtle" data-action="archive-drafts">${icon("archive")}Entwürfe archivieren</button></div></details></div>${cards}`;
    }
  }
  else if(view==='list')$('#content').innerHTML=summary+renderAgenda(displayPeriod);
  else{
    const slots=range!=='month'&&state.channels.some(c=>c.postingSchedule?.slots?.length)?calendarSlots(state,p,{channel}):[];
    const calendar=range==='day'
      ?renderDayPlan(displayPeriod,slots,{day:dateKey(anchor),zone:currentZone(),renderPost:postCard,renderSlot:renderSlotButton})
      :range==='month'?renderMonth(displayPosts):renderWeek(displayPosts,slots);
    const shelf=plannerLoaded&&!filtered?draftShelf(state.posts.filter(p=>!p.tags?.some(proposalLabel)),cover,series):'';
    $('#content').innerHTML=summary+jumpSuggestion+calendar+shelf;
  }
  $('#jump-date').value=dateKey(anchor);
  if(view==='ideas')$('#idea-label-filter-wrap').replaceChildren($('#content .idea-label-filter'));
  $('#content').dataset.planningRenderedAt=planningRenderedAt;
  if(draftFocus&&!restoreDraftCardFocus(draftFocus,$('#content')))$('#main').focus();
}
function notify(message,undo){clearTimeout(toastTimer);$('#toast-text').textContent=message;$('#toast').hidden=false;undoAction=undo||null;$('#toast-undo').hidden=!undo;toastTimer=setTimeout(()=>{$('#toast').hidden=true;undoAction=null},undo?12000:6500)}
async function persist(next,{requireReceipt=false}={}){try{const result=await store.save(normalizeState(next));if(requireReceipt&&(!result||!Number.isSafeInteger(result.revision)||result.revision!==next.revision+1||!Array.isArray(result.posts)))throw Error('Speicherbestätigung unklar. Bitte neu laden und den gespeicherten Stand prüfen; nicht erneut speichern.');state=normalizeState(result||next);render();return true}catch(error){const editing=$('#composer').open||$('#idea-dialog').open;const message=error?.status===409||error?.code==='CONFLICT'?(editing?'Die Planung wurde inzwischen geändert. Deine Eingabe bleibt hier erhalten. Kopiere sie vor dem Neuladen und übernimm sie anschließend in die aktuelle Fassung.':'Die Planung wurde inzwischen geändert. Diese Änderung wurde nicht gespeichert. Lade den aktuellen Stand, bevor du es erneut versuchst.'):error?.message||(editing?'Speichern fehlgeschlagen. Deine Eingabe bleibt geöffnet.':'Speichern fehlgeschlagen. Die Änderung wurde nicht übernommen.');if($('#composer').open){$('#form-errors').hidden=false;$('#form-errors').textContent=message;}if($('#idea-dialog').open){$('#idea-errors').hidden=false;$('#idea-errors').textContent=message;}notify(message);return false}}
function editorSnapshot(){return JSON.stringify({title:typeof composerLabelState==='undefined'?'':composerLabelState?.title??'',savedAlt:typeof savedAltEdit!=='undefined'&&savedAltEdit&&$('#media-alt')?.value!==composerMedia?.alt?$('#media-alt')?.value:null,planning:composerTiming.snapshot,tags:$('#post-tags').value,text:composerBaseText,variantTexts:composerVariantTexts,channels:$$('#composer-channels input:checked').map(i=>i.value),date:$('#post-date').value,time:$('#post-time').value,zone:$('#post-zone').value,mediaItems:composerImages.items,...(typeof composerChannelMedia!=='undefined'&&composerChannelMedia?{channelMediaItems:composerChannelMedia}:{}),cover:composerCover})}
function setComposerDate(date){$('#post-date').value=date;$('#post-time').value='10:00'}
function populateZoneSelect(el,selected){const common=[defaultTimeZone(),'Europe/Berlin','Europe/Vienna','Europe/Zurich','Europe/London','America/New_York','America/Los_Angeles','Asia/Tokyo','Australia/Sydney','UTC',selected];const zones=[...new Set(common)].filter(isTimeZone);el.innerHTML=zones.map(zone=>`<option value="${esc(zone)}" ${zone===selected?'selected':''}>${esc(zone)}</option>`).join('')}
function renderComposerChannels(channels){
  if(!Array.isArray(channels)||new Set(channels).size!==channels.length||channels.some(id=>!CHANNELS.some(c=>c.id===id)))throw Error('Kanalreihenfolge kann nicht verlustfrei übernommen werden.');
  const available=(state.channels??CHANNELS).filter(c=>c.enabled!==false).map(c=>c.id);
  const choices=[...channels.map(id=>CHANNELS.find(c=>c.id===id)),...CHANNELS.filter(c=>available.includes(c.id)&&!channels.includes(c.id))];
  $('#composer-channels').innerHTML=choices.map(c=>`<label class="channel-choice">${platform(c.id)}
    <span class="composer-channel-label"><span>${c.name}</span><small hidden id="account-hint-${c.id}" data-composer-account="${c.id}"></small></span>
    <input type="checkbox" name="channels" value="${c.id}" ${channels.includes(c.id)?'checked':''} aria-label="${c.name} auswählen" aria-describedby="account-hint-${c.id}"></label>`).join('');
}
function openComposer(id=null,date=null,draft=false,continuation=null){if(!state||saving||workspacePlannerReading)return;videoWorkspaceVersion=2;cancelSavedAlt(false);savedTextPicker?.close({restoreFocus:false});postTemplatePicker?.close({restoreFocus:false});closeDraftSplit();composerSavedRevision=state.revision;queuePanel?.reset();composerGeneration++;mediaGeneration++;mediaLoading=false;returnFocus=document.activeElement;editingId=id;const post=id?state.posts.find(p=>p.id===id):null;if(id&&(!post||post.status==='archived'))return;composerChannelMedia=post?.channelMediaItems?structuredClone(post.channelMediaItems):null;channelPreviewIndex={};composerRestoredWorkspace=false;$('#calendar-reschedule-summary').hidden=true;composerTiming.open(post,{appointment:!!date||!!continuation?.appointment});composerIdeaFingerprint=post?.status==='idea'?prepareIdeaDraft(post).sourceFingerprint:null;$('#composer-title').textContent=post?.status==='idea'?'Aus Idee wird Beitrag':post?'Beitrag bearbeiten':draft?'Entwurf erstellen':'Beitrag erstellen';$('#idea-origin').hidden=post?.status!=='idea';$('#idea-origin').textContent=post?.status==='idea'?`Beim Speichern wird „${ideaTitle(post)}“ zum Beitrag.`:'';$('#variant-announcement').textContent='';composerBaseText=post?.text??continuation?.seed?.text??'';composerVariantTexts=structuredClone(post?.variantTexts??continuation?.seed?.variantTexts??{});activeTextTarget='base';$('#post-text').value=composerBaseText;$('#post-tags').value=formatIdeaTags(post?.tags||[]);$('#composer-actions').open=$('#continue-composer').checked;composerLabelState={title:post?.title||'',tags:[...(post?.tags||[])],raw:formatIdeaTags(post?.tags||[]),rendered:$('#post-tags').value,baseline:formatIdeaTags(post?.tags||[])};composerMissingMedia=false;$('#workspace-missing-media').hidden=true;composerImages.reset(post?.mediaItems||[]);composerMedia=composerImages.selected;composerCover=post?.cover||null;const channels=continuation?.channels||post?.channels||defaultPostChannels(state.channels,channel,draft);
  if(!post&&continuation?.reuse){
    const {mediaItems,tags,title}=continuation.reuse;
    composerImages.reset(mediaItems);
    composerMedia=composerImages.selected;
    const raw=formatIdeaTags(tags);
    $('#post-tags').value=raw;
    composerLabelState={title,tags:[...tags],raw,rendered:$('#post-tags').value,baseline:raw};
    $('#composer-title').textContent='Neuer Entwurf';
  }
  renderComposerChannels(channels);const tomorrow=addDays(zonedNow(post?.timeZone||currentZone()),1);setComposerDate(date||post?.scheduledAt?.slice(0,10)||dateKey(tomorrow));if(post?.scheduledAt)$('#post-time').value=post.scheduledAt.slice(11,16);populateZoneSelect($('#post-zone'),continuation?.timeZone||post?.timeZone||currentZone());if(continuation?.appointment){
  const appointment=continuation.appointment;
  $('#post-date').value=appointment.local.slice(0,10);
  $('#post-time').value=appointment.local.slice(11);
  if(appointment.scheduleBinding)composerTiming.select({
    scheduledInstant:appointment.scheduledAt,
    scheduleBinding:appointment.scheduleBinding
  });
}else if(continuation&&!continuation.fromLibrary){$('#post-date').value='';$('#post-time').value='';$('#media-file').value='';}$('#edit-actions').hidden=!post||post.status==='idea';$('#form-errors').hidden=true;$('#schedule-post').disabled=false;$('#save-draft').disabled=false;$('#post-date').min=dateKey(zonedNow($('#post-zone').value));renderMediaEditor();renderVariantTabs();renderPreview();initialEditor=editorSnapshot();$('#composer').showModal();
  if(typeof brandPicker==='function'){
    composerBrands=brandPicker($('#composer-brand'),{postId:post?.id||null,initial:continuation?.brandId,
      warn:text=>{if($('#composer').open){$('#form-errors').hidden=false;$('#form-errors').textContent=text}}});
  }
  const mastodon=refreshMastodonPlanningStatus($('#composer'));if(typeof composerAccounts!=='undefined')void composerAccounts?.open(mastodon);if(!workspaceRestoring)workspaceUI?.editorOpened({sourcePostId:post?.id||null,basePlannerRevision:Number.isSafeInteger(store.plannerRevision)?store.plannerRevision:null});if(typeof updateChannelMediaAvailability==='function')updateChannelMediaAvailability();updateDraftSplitAvailability();const openedGeneration=composerGeneration,focusAtOpen=document.activeElement;requestAnimationFrame(()=>{if(composerGeneration!==openedGeneration||!$('#composer').open)return;if($('#calendar-reschedule-summary').hidden){if(document.activeElement!==focusAtOpen)return;$('#composer .composer-body').scrollTop=0;$('#post-text').focus({preventScroll:true});}else{$('#post-date').scrollIntoView({block:'center'});$('#post-date').focus({preventScroll:true});}})}
function applyCalendarReschedule(post,proposal){
  if(calendarRescheduleBusy()||proposal.unchanged)return false;
  openComposer(post.id);
  if(!$('#composer').open||editingId!==post.id)return false;
  composerTiming.manual();$('#post-date').value=proposal.local.slice(0,10);$('#post-time').value=proposal.local.slice(11,16);
  const summary=$('#calendar-reschedule-summary');summary.textContent=proposal.from.replace('T',' · ')+' → '+proposal.to.replace('T',' · ')+' · '+proposal.calendarZone;summary.hidden=false;
  renderPreview();$('#post-date').focus();return true;
}
function calendarRescheduleBusy(fromAI=false){
  const blocking=fromAI?'dialog[open]:not(.ai-desk)':'dialog[open]:not(#calendar-reschedule-dialog)';
  return !plannerLoaded||saving||mediaLoading||workspacePlannerReading||workspaceRestoring||!!document.querySelector(blocking);
}
function askDiscard(){if(saving)return;if(editorSnapshot()===initialEditor&&!workspaceUI?.hasUnsavedLocalInput||workspaceUI?.canCloseSafely&&!savedAltEdit&&!composerImages.items.some(item=>item.dataUrl)&&!composerMissingMedia){closeComposer();return}showInfo('Änderungen verwerfen?',`<p>Nicht bestätigte Änderungen und lokale Mediendateien gehen beim Schließen verloren. Bereits gesicherte Arbeitsfassungen bleiben zur Wiederaufnahme erhalten. Möchtest du den Editor trotzdem schließen?</p><div class="settings-actions"><button class="button subtle" data-action="close-info">Weiter bearbeiten</button><button class="button primary" data-action="discard-composer">Änderungen verwerfen</button></div>`)}
function closeComposer(){videoTailEditor.close();videoTailTarget=null;videoSelectionController?.abort();videoSelectionController=null;for(const v of $$('#composer video'))v.pause();videoPreviewURLs.clear();clearMastodonPlanningStatus();composerFileDrop.reset();if(typeof channelMediaUI!=='undefined'&&channelMediaUI?.isOpen&&!channelMediaUI.close())return;if(typeof composerAccounts!=='undefined')composerAccounts?.close();if(typeof composerLogin!=='undefined')composerLogin.clear();composerChannelMedia=null;channelPreviewIndex={};cancelSavedAlt(false);savedTextPicker?.close({restoreFocus:false});postTemplatePicker?.close({restoreFocus:false});closeDraftSplit();imageStudio.close({force:true});composerTiming.open();workspaceUI?.editorClosed();queuePanel?.reset();composerGeneration++;mediaGeneration++;mediaLoading=false;if($('#info-dialog').open)$('#info-dialog').close();$('#composer').close();editingId=null;composerIdeaFingerprint=null;composerRestoredWorkspace=false;composerImages.reset();composerMedia=null;composerCover=null;returnFocus?.isConnected?returnFocus.focus():(view==='drafts'&&returnFocus?.dataset?.draftOccurrence&&restoreDraftCardFocus(returnFocus,$('#content')))||$('#main').focus()}
function renderImageReorderControls(count,index){
 if(count<2)return '';
 return `<div class="media-reorder" role="group" aria-label="Bildreihenfolge"><button type="button" class="icon-button" data-action="move-media-left" aria-label="Bild nach links verschieben" title="Bild nach links verschieben" ${index===0?'disabled':''}>${icon('chevron-left')}</button><button type="button" class="icon-button" data-action="move-media-right" aria-label="Bild nach rechts verschieben" title="Bild nach rechts verschieben" ${index===count-1?'disabled':''}>${icon('chevron-right')}</button></div>`;
}
function renderMediaEditor(){const rich=typeof composerChannelMedia!=='undefined'&&!!composerChannelMedia;$('#media-total').hidden=rich||!composerImages.length;for(const id of ['add-media','add-video','add-media-batch','choose-saved-image','generate-post-image']){const el=$('#'+id);if(el)el.disabled=rich||saving;}const lock=$('#channel-media-lock');if(lock){lock.hidden=!rich;lock.textContent=state.posts?.find(p=>p.id===editingId)?.status==='draft'?'Medien je Kanal · unter „Weitere Optionen“ bearbeiten.':'Medien je Kanal · Vorschau wechseln.';}const drop=$('#composer-file-drop');if(drop)drop.hidden=rich;if(rich){$('#media-strip').innerHTML='';$('#media-total').textContent='';$('#media-editor').hidden=true;return;}composerMedia=composerImages.selected;if(isVideoMedia(composerMedia)){
 const m=composerMedia,mp4=m.type==='video/mp4';
 $('#media-strip').innerHTML='';
 $('#media-total').textContent='1 Video';
 const media=$('#media-editor');
 media.hidden=false;
 media.className='media-editor video-attachment';
 media.innerHTML=`
   <div class="video-file-name">${icon('video')}<strong><bdi>${esc(m.name)}</bdi></strong>
     <button type="button" class="icon-button" data-action="remove-media" aria-label="Video entfernen" title="Video entfernen">${icon('x')}</button>
   </div>
   <div class="media-alt">
     ${m.id?`<span class="video-description-label">Beschreibung ${icon('lock')}<span class="sr-only">(schreibgeschützt)</span></span>
       <p id="media-alt" tabindex="-1">${esc(m.alt||'Keine Beschreibung hinterlegt.')}</p>`:
       `<label for="media-alt">Beschreibung</label><textarea id="media-alt" rows="3" maxlength="2000" placeholder="Was ist im Video zu sehen?">${esc(m.alt||'')}</textarea>`}
   </div>
   <details class="ui-disclosure composer-video-tools">
     <summary>Video bearbeiten${icon('chevron-down')}</summary>
     <div class="video-tool-group" role="group" aria-labelledby="video-backup-label">
       <strong id="video-backup-label">Original sichern</strong>
       <div class="video-tool-actions">
         <a class="button subtle" href="${esc(mediaSource(m))}" download="${esc(m.name)}">${icon('download')}Original herunterladen</a>
         <button type="button" class="button subtle" data-action="preserve-video-original" aria-describedby="preserve-original-status">${icon('copy')}Als Entwurf sichern</button>
       </div>
       <div id="preserve-original-status" role="status" class="field-hint">${m.id?'Speichere offene Änderungen, bevor du das Original als Entwurf sicherst.':'Für eine Kopie als Entwurf speichere den Beitrag und öffne ihn erneut.'}${preservedOriginalLink()}</div>
     </div>
     <div class="video-tool-group" role="group" aria-labelledby="video-trim-label">
       <strong id="video-trim-label">${mp4?'MP4':'WebM'} kürzen</strong>
       <div class="video-tool-actions">
         ${mp4?`<button type="button" class="button subtle" data-action="trim-video-start">${icon('scissors')}Anfang kürzen (ohne Ton)</button>`:''}
         <button type="button" class="button subtle" data-action="trim-video-tail">${icon('scissors')}Ende kürzen</button>
       </div>
     </div>
   </details>`;
 return;
}
videoPreviewURLs.clear();const strip=$('#media-strip');strip.innerHTML=composerImages.rows.map((row,index)=>`<button type="button" class="carousel-thumb" data-media-key="${esc(row.key)}" aria-label="Bild ${index+1} auswählen" aria-pressed="${row.key===composerImages.selectedKey}"><img src="${esc(mediaSource(row.media))}" alt=""><span>${index+1}</span></button>`).join('');$('#media-total').textContent=`${composerImages.length} / 10 Bilder`;const media=$('#media-editor');if(composerMedia){media.hidden=false;media.className='media-editor';media.innerHTML=`<img class="media-thumbnail" src="${esc(mediaSource(composerMedia))}" alt="${esc(composerMedia.alt)}"><div class="media-alt"><label for="media-alt">Alternativtext${imageAltIsReadOnly(composerMedia)?' (schreibgeschützt)':''}</label><input id="media-alt" maxlength="${imageAltIsReadOnly(composerMedia)?2000:500}" ${imageAltIsReadOnly(composerMedia)?'readonly':''} placeholder="Was ist auf dem Bild zu sehen?" value="${esc(composerMedia.alt||'')}"></div>${imageAltIsReadOnly(composerMedia)?`<button type="button" class="button subtle" data-action="edit-saved-alt">${icon('edit')}Beschreibung ändern</button>`:''}<button type="button" class="button subtle media-edit-action" data-action="edit-image">${icon('crop')}Bild bearbeiten / ersetzen</button>${renderImageReorderControls(composerImages.length,composerImages.index)}<button type="button" class="icon-button" data-action="remove-media" aria-label="Bild entfernen">${icon('x')}</button>`}else if(composerCover){media.hidden=false;media.className='media-editor';media.innerHTML=`<div class="cover cover-${composerCover}" data-demo-cover role="img" aria-label="Demo-Illustration"></div><div class="media-alt"><label>Demo-Illustration</label><span class="field-hint">Abstraktes Beispielbild</span></div><button type="button" class="icon-button" data-action="remove-media" aria-label="Demo-Illustration entfernen">${icon('x')}</button>`}else{media.hidden=true;media.innerHTML=''}}
function refreshMediaFocus(action=null){
  renderMediaEditor();renderPreview();
  const requested=action?Array.from(document.querySelectorAll('#media-editor [data-action], #preview-cover [data-action]')).find(button=>button.dataset.action===action&&!button.disabled):null;
  const selected=composerImages.length===1 ? $('#media-editor [data-action="edit-image"]') :
    Array.from(document.querySelectorAll('#media-strip [data-media-key]')).find(button=>button.dataset.mediaKey===composerImages.selectedKey);
  (requested||selected||$('#add-media'))?.focus({preventScroll:true});
}
function editorPost(){return{...(typeof composerLabelState!=='undefined'&&composerLabelState?.title?{title:composerLabelState.title}:{}),...(typeof editingId!=='undefined'&&editingId?{id:editingId}:{}),text:composerBaseText,variantTexts:composerVariantTexts,channels:$$('#composer-channels input:checked').map(i=>i.value),mediaItems:composerImages.items,...(typeof composerCover!=='undefined'&&composerCover?{cover:composerCover}:{}),...(typeof composerChannelMedia!=='undefined'&&composerChannelMedia?{channelMediaItems:composerChannelMedia}:{})}}
function renderVariantTabs(){
  const post=editorPost();if(activeTextTarget!=='base'&&!post.channels.includes(activeTextTarget))activeTextTarget='base';
  const tracker=typeof document!=='undefined'&&document.getElementById?.('compose-link');
  if(tracker)tracker.hidden=!post.id||!post.channels.length;
  const targets=[{id:'base',name:'Basistext'},...post.channels.map(id=>CHANNELS.find(c=>c.id===id))];
  $('#variant-tabs').innerHTML=targets.map(c=>`<button type="button" role="tab" id="text-tab-${c.id}" data-text-target="${c.id}" aria-controls="variant-panel" aria-selected="${c.id===activeTextTarget}" tabindex="${c.id===activeTextTarget?'0':'-1'}" class="variant-tab ${c.id===activeTextTarget?'active':''}" aria-label="${esc(c.name)}${c.id==='base'?'':hasTextVariant(post,c.id)?', eigener Text':', Basistext'}">${c.id==='base'?icon('layers'):platform(c.id,'tiny')}<span>${esc(c.name)}</span>${c.id!=='base'&&hasTextVariant(post,c.id)?'<span class="custom-dot" aria-hidden="true"></span>':''}</button>`).join('');
  $('#variant-panel').setAttribute('aria-labelledby',`text-tab-${activeTextTarget}`);
}
function updateVariantSummary(){
  const post=editorPost(),target=CHANNELS.find(c=>c.id===activeTextTarget),custom=activeTextTarget!=='base'&&hasTextVariant(post,activeTextTarget);
  $('.editor-label label').textContent=target?`Text für ${target.name}`:'Beitragstext';
  $('#variant-mode-hint').textContent=target&&!custom?'Verwendet den Basistext.':'';
  $('#reset-variant').hidden=!custom;
  const review=renderChannelTextReview(post,CHANNELS),warning=$('#channel-review-summary');
  if(warning.textContent!==review.warning)warning.textContent=review.warning;
  warning.hidden=!review.warning;
  $('#channel-review-items').innerHTML=review.items;
  // Update labels without replacing the currently focused tab during typing.
  $$('#variant-tabs [data-text-target]').forEach(tab=>{const id=tab.dataset.textTarget;if(id==='base')return;const own=hasTextVariant(post,id);tab.setAttribute('aria-label',`${CHANNELS.find(c=>c.id===id).name}, ${own?'eigener Text':'Basistext'}`);const dot=tab.querySelector('.custom-dot');if(own&&!dot){const mark=document.createElement('span');mark.className='custom-dot';mark.setAttribute('aria-hidden','true');tab.append(mark)}else if(!own&&dot)dot.remove()});
}
function switchTextTarget(target,focusEditor=false){
  const selected=editorPost().channels;
  if(target!=='base'&&!selected.includes(target))return;
  loginTab=target!=='base'&&selected.length>1?{target,selected,generation:composerGeneration}:null;
  activeTextTarget=target;$('#post-text').value=target==='base'?composerBaseText:effectiveText(editorPost(),target);renderVariantTabs();renderPreview(target==='base'?null:target);if(focusEditor)$('#post-text').focus();else $(`#text-tab-${target}`).focus();
}
function handleTextInput(){if(activeTextTarget==='base')composerBaseText=$('#post-text').value;else composerVariantTexts[activeTextTarget]=$('#post-text').value;renderPreview()}
function handleChannelChange(event){
  const input=event.target;if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia){input.checked=!input.checked;return;}if(composerTiming.snapshot.scheduleBinding||composerTiming.snapshot.needsReplan){input.checked=!input.checked;renderTimingStatus();return;}if(!input.checked&&hasTextVariant(editorPost(),input.value)){input.checked=true;const name=CHANNELS.find(c=>c.id===input.value).name;showInfo('Kanalvariante entfernen?',`<p>Für ${esc(name)} hast du einen eigenen Text. Wenn du diesen Kanal entfernst, wird seine Version aus dem Beitrag entfernt. Der Basistext und andere Kanäle bleiben erhalten.</p><div class="settings-actions"><button class="button subtle" data-action="close-info">Kanal behalten</button><button class="button primary" data-action="remove-variant-channel" data-variant-channel="${esc(input.value)}">Kanal entfernen</button></div>`);return}
  if(activeTextTarget!=='base'&&!editorPost().channels.includes(activeTextTarget))switchTextTarget('base');renderVariantTabs();renderPreview();
}
function askResetVariant(){const id=activeTextTarget;if(id==='base'||!hasTextVariant(editorPost(),id))return;const name=CHANNELS.find(c=>c.id===id).name;showInfo('Wieder den Basistext verwenden?',`<p>Der eigene Text für ${esc(name)} wird durch den aktuellen Basistext ersetzt. Spätere Änderungen am Basistext gelten dann wieder für diesen Kanal.</p><div class="settings-actions"><button class="button subtle" data-action="close-info">Eigenen Text behalten</button><button class="button primary" data-action="reset-variant-confirm" data-variant-channel="${esc(id)}">Basistext verwenden</button></div>`)}
function syncComposerTitle(selected) {
  const field=$('#post-title-field'),input=$('#post-title');
  if (!field || !input || !composerLabelState) return;
  field.hidden=!selected.some(id=>['youtube','pinterest','reddit'].includes(id));
  if (input.value!==composerLabelState.title) input.value=composerLabelState.title;
}
function renderPreview(preferredChannel=null){
  updateDraftSplitAvailability();
  if(typeof updateChannelMediaAvailability==='function')updateChannelMediaAvailability();
  queuePanel?.invalidate();
  const post=editorPost(),selected=post.channels,choice=$('#preview-channel'),previous=preferredChannel||choice.value;
  if(typeof updateDeliveryAction==='function')updateDeliveryAction(selected);
  if(typeof syncComposerTitle==='function')syncComposerTitle(selected);
  const mastodonSelected=selected.includes('mastodon');
  $('#mastodon-planning-status').hidden=!mastodonSelected;
  $('#composer-mastodon-details').hidden=!mastodonSelected;
  const options=selected.map(id=>CHANNELS.find(c=>c.id===id)).filter(Boolean)
    .map(c=>`<option value="${c.id}">${c.name}</option>`).join('')||'<option value="">Basistext</option>';
  if(choice.innerHTML!==options)choice.innerHTML=options;
  if(!saving)choice.disabled=!selected.length;
  choice.hidden=selected.length<2;
  if(selected.includes(previous))choice.value=previous;
  const active=CHANNELS.find(c=>selected.includes(c.id)&&c.id===choice.value)||{id:'base',name:'Basistext'};
  const text=active.id==='base'?composerBaseText:effectiveText(post,active.id)||'';
  const bodyOptional=!text.trim()&&imageOnlyPlanningAllowed(post,active.id);
  const titleOnly=active.id==='reddit'&&bodyOptional;
  const placeholder=!text&&!bodyOptional;
  $('#preview-name').textContent=active.name;
  if(typeof composerAccounts!=='undefined')composerAccounts?.updateSelection(active.id);
  const platformMark=$('#preview-avatar');
  if(platformMark.dataset.channel!==active.id){
    platformMark.dataset.channel=active.id;
    platformMark.innerHTML=active.id==='base'?'':platform(active.id);
    platformMark.hidden=active.id==='base';
  }
  $('#preview-text').textContent=titleOnly?post.title.trim():placeholder?'Noch kein Text':text||(active.id==='youtube'?post.title:'');
  $('#preview-text').classList.toggle('placeholder',placeholder);
  const rich=typeof composerChannelMedia!=='undefined'&&composerChannelMedia;
  const previewItems=rich?(composerChannelMedia[active.id]||[]):composerImages.items;
  const previewIndex=rich?Math.min(channelPreviewIndex[active.id]||0,Math.max(0,previewItems.length-1)):composerImages.index;
  const previewMedia=rich?previewItems[previewIndex]:composerMedia;
  const previewMarkup=cover({mediaItems:previewMedia?[previewMedia]:[],cover:rich?null:composerCover},'',true)+(previewItems.length>1?`<div class="carousel-navigation" role="group" aria-label="Bildervorschau"><button type="button" class="icon-button" data-action="${rich?'previous-channel-media':'previous-media'}" aria-label="Vorheriges Bild" title="Vorheriges Bild" ${previewIndex===0?'disabled':''}>${icon('chevron-left')}</button><span aria-live="polite">${previewIndex+1} / ${previewItems.length}</span><button type="button" class="icon-button" data-action="${rich?'next-channel-media':'next-media'}" aria-label="Nächstes Bild" title="Nächstes Bild" ${previewIndex===previewItems.length-1?'disabled':''}>${icon('chevron-right')}</button></div>`:'');
  if(!isVideoMedia(previewMedia)||$('#preview-cover').dataset.videoSource!==mediaSource(previewMedia)){
    $('#preview-cover').innerHTML=previewMarkup;
    $('#preview-cover').dataset.videoSource=isVideoMedia(previewMedia)?mediaSource(previewMedia):'';
  }
  if(isVideoMedia(previewMedia))$('#preview-cover video')?.setAttribute('aria-label',previewMedia.alt||previewMedia.name);
  updateVisualPresentation({channelId:active.id,preview:$('.social-preview')});
  const currentText=activeTextTarget==='base'?composerBaseText:effectiveText(post,activeTextTarget),count=characterCount(currentText),inherit=inheritedChannels(post);const target=CHANNELS.find(c=>c.id===activeTextTarget),limit=target?target.limit:inherit.length?Math.min(...inherit.map(id=>CHANNELS.find(c=>c.id===id).limit)):null;
  $('#character-counter').textContent=limit?`${count.toLocaleString('de-DE')} / ${limit.toLocaleString('de-DE')} Zeichen`:`${count.toLocaleString('de-DE')} Zeichen`;$('#character-counter').classList.toggle('over-limit',limit&&count>limit);
  $('#character-hint').textContent=!selected.length?'':limit&&count>limit?'Zeichenlimit überschritten. Als Entwurf speicherbar.':'';
  if(typeof renderComposerAttachmentReview==='function')renderComposerAttachmentReview(post);
  renderTimingStatus();updateVariantSummary();if($('#composer').open&&!workspaceRestoring&&!saving)workspaceUI?.captureChanged();
}
function renderComposerAttachmentReview(post=editorPost()){
  if(saving)return;
  const region=$('#attachment-review'),list=$('#attachment-review-notes');
  const thumbnails=$$('#media-strip .carousel-thumb img');
  const markup=renderChannelMediaReview(post,CHANNELS,{
    editable:!post.channelMediaItems,
    getStoredMediaSize:typeof store==='undefined'?undefined:store.getStoredMediaSize,
    size:(_,item,index)=>loadedImageSize(post.channelMediaItems?$('#preview-cover img'):thumbnails[index],mediaSource(item))
  });
  region.hidden=!markup;
  if(list.innerHTML===markup)return;
  const focused=list.contains(document.activeElement)?document.activeElement.dataset:null;
  list.innerHTML=markup;
  if(focused)Array.from(list.querySelectorAll('button')).find(({dataset})=>
    dataset.attachmentReviewAction===focused.attachmentReviewAction&&
    dataset.attachmentReviewChannel===focused.attachmentReviewChannel&&
    dataset.attachmentReviewIndex===focused.attachmentReviewIndex)?.focus({preventScroll:true});
}
function handleAttachmentReviewAction(event){
  const button=event.target.closest('button[data-attachment-review-action]');
  if(!button||!$('#composer').open||saving||mediaLoading||savedAltEdit||composerChannelMedia)return;
  const {attachmentReviewAction:action,attachmentReviewChannel:channelId,attachmentReviewIndex:index}=button.dataset;
  if(!editorPost().channels.includes(channelId))return;
  if(action==='add-video'&&!composerImages.length){
    $('#add-video').focus();
    $('#add-video').click();
    return;
  }
  if(action==='add-image'&&!composerImages.length){
    $('#add-media').focus();
    $('#add-media').click();
    return;
  }
  const row=composerImages.rows[Number(index)];
  if(!row)return;
  if(composerImages.selectedKey!==row.key)$('#media-strip').children[Number(index)]?.click();
  if(composerImages.selectedKey!==row.key)return;
  if(action==='edit-image'&&!isVideoMedia(row.media)){
    const control=$('#media-editor [data-action="edit-image"]');
    control?.focus();
    control?.click();
  }else if(action==='edit-description'){
    const field=$('#media-alt');
    if(field?.readOnly)openSavedAlt();
    else field?.focus();
  }
}
function renderTimingStatus(){
  const timing=composerTiming.snapshot,bound=!!timing.scheduleBinding,locked=bound||timing.needsReplan;
  $('#post-date').readOnly=locked;$('#post-time').readOnly=locked;if(!saving)$('#post-zone').disabled=locked;
  for(const field of $$('#composer-channels input'))if(!saving)field.disabled=locked||(typeof composerChannelMedia!=='undefined'&&!!composerChannelMedia);
  if(typeof composerAccounts!=='undefined')composerAccounts?.updateSelection();
  const post={...editorPost(),status:'scheduled',scheduledAt:$('#post-date').value&&$('#post-time').value?`${$('#post-date').value}T${$('#post-time').value}`:null,timeZone:$('#post-zone').value,...timing};
  const summary=$('#composer-schedule-label');
  if(summary){
    const date=post.scheduledAt?.slice(0,10),time=post.scheduledAt?.slice(11);
    const hasAppointment=date&&time&&!timing.needsReplan;
    summary.textContent=hasAppointment
      ?`${dateLabel(new Date(`${date}T12:00`),{weekday:'short',day:'numeric',month:'short'})} · ${time}`
      :'Termin wählen';
    const action=locked?'Termin prüfen':'Termin bearbeiten';
    summary.parentElement?.setAttribute('aria-label',hasAppointment?`${action} · ${summary.textContent}`:summary.textContent);
  }
  const review=bound&&inspectScheduleBinding(post,state.channels).state==='needs_review';
  $('#schedule-binding-status').innerHTML=`${bound&&!review?'<span>An Posting-Zeit gebunden.</span>':''}${locked?`<button type="button" class="button subtle" data-action="manual-time">${timing.needsReplan?'Termin neu wählen':'Terminbindung lösen'}</button>`:''}${renderPlanningGuidance(post,state.channels,{needsReplan:timing.needsReplan})}`;
}
function manualComposerTime(){if(saving)return;const replan=composerTiming.snapshot.needsReplan;composerTiming.manual();if(replan){$('#post-date').value='';$('#post-time').value='';}renderPreview();$('#post-date').focus();}
function composerTimeChanged(event){
  composerTiming.changed($('#post-date').value+'T'+$('#post-time').value,$('#post-zone').value,
    {userInput:event?.type==='input'&&!saving&&!workspaceRestoring});
  queuePanel?.invalidate();
  renderTimingStatus();
  if(typeof updateVariantMedia==='function')updateVariantMedia();
  updateDeliveryAction(editorPost().channels);
  if(!saving&&!workspaceRestoring)workspaceUI?.captureChanged();
}
function currentComposerRawTags(){const value=$('#post-tags').value;return composerLabelState&&value===composerLabelState.rendered?composerLabelState.raw:value;}
function captureWorkspacePayload(){if(videoWorkspaceVersion<4&&composerImages.items.some(isVideoMedia))videoWorkspaceVersion=3;const metadata=item=>({alt:item.alt??'',name:item.name??'',type:item.type??''});return {schemaVersion:videoWorkspaceVersion,planning:composerTiming.planning,title:composerLabelState?.title||'',tags:[...(composerLabelState?.tags||[])],rawTags:currentComposerRawTags(),baselineRenderedTags:composerLabelState?.baseline||'',text:composerBaseText,variantTexts:structuredClone(composerVariantTexts),channels:$$('#composer-channels input:checked').map(x=>x.value),date:$('#post-date').value,time:$('#post-time').value,timeZone:$('#post-zone').value,mediaItems:composerImages.items.map(item=>item.id&&item.url&&!item.dataUrl?{kind:isVideoMedia(item)?'planner_video':'planner_image',id:item.id,...metadata(item)}:{kind:'local_omitted',...metadata(item)}),cover:composerCover,activeTextTarget,...(typeof composerChannelMedia!=='undefined'&&composerChannelMedia?captureWorkspaceChannelMedia(composerChannelMedia,$$('#composer-channels input:checked').map(x=>x.value),videoWorkspaceVersion):{})};}
function canRestoreWorkspace(){return !saving&&!mediaLoading&&!$('#composer').open&&!$('#idea-dialog').open&&!workspacePlannerReading;}
async function refreshWorkspacePlanner(workspace){if(!canRestoreWorkspace())throw Error('Schließe zuerst den aktuellen Editor.');workspacePlannerReading=true;try{const loaded=await store.load();state=normalizeState(loaded);render();const accepts=(type,value)=>{const input=document.createElement('input');input.type=type;input.value=value;return input.value===value;};return workspaceRestoreDecision(workspace,{posts:state.posts,revision:store.plannerRevision,allowedChannels:CHANNELS.map(c=>c.id),isTimeZone,dateAccepts:v=>accepts('date',v),timeAccepts:v=>accepts('time',v)});}finally{workspacePlannerReading=false;}}
function applyWorkspaceRestore(workspace,payload,{asCopy}){if(!asCopy&&![4,5].includes(payload.schemaVersion)&&state.posts.find(p=>p.id===workspace.sourcePostId)?.channelMediaItems)throw Error('Kanalmedien können nicht durch eine frühere Arbeitsfassung ersetzt werden. Als neue Kopie öffnen.');const restoredMedia=workspaceRestoreMedia(workspace,payload),restoredChannels=[4,5].includes(payload.schemaVersion)?projectWorkspaceChannelMedia(payload,restoredMedia):null;workspaceRestoring=true;try{openComposer(asCopy?null:workspace.sourcePostId,null,true);videoWorkspaceVersion=payload.schemaVersion>=3?payload.schemaVersion:2;composerLabelState={title:payload.title,tags:[...payload.tags],raw:payload.rawTags,baseline:payload.baselineRenderedTags};$('#post-tags').value=payload.rawTags;composerLabelState.rendered=$('#post-tags').value;composerBaseText=payload.text;composerVariantTexts=structuredClone(payload.variantTexts);renderComposerChannels(payload.channels);activeTextTarget=payload.activeTextTarget;$('#post-text').value=activeTextTarget==='base'?composerBaseText:effectiveText(editorPost(),activeTextTarget);$('#post-date').value=payload.date;$('#post-time').value=payload.time;populateZoneSelect($('#post-zone'),payload.timeZone);composerChannelMedia=restoredChannels;composerImages.reset(restoredChannels?restoredChannels[payload.channels[0]]:restoredMedia);composerMedia=composerImages.selected;composerCover=payload.cover;composerMissingMedia=false;$('#workspace-missing-media').hidden=!composerMissingMedia;composerRestoredWorkspace=true;$('#composer-title').textContent=asCopy?'Arbeitsfassung als neuer Beitrag':'Arbeitsfassung weiterbearbeiten';composerTiming.restore(workspace,payload,{asCopy,source:asCopy?null:state.posts.find(p=>p.id===workspace.sourcePostId)});renderMediaEditor();renderVariantTabs();renderPreview();initialEditor=editorSnapshot();}finally{workspaceRestoring=false;}}
function continueComposerBlocked(){return (typeof composerChannelMedia!=='undefined'&&!!composerChannelMedia)||!$('#composer').open||workspacePlannerReading||workspaceRestoring||splitPending||splitNeedsReload||imageStudio.hasPendingWork||!!document.querySelector('dialog[open]:not(#composer)');}
function continueSavedPostMatches(post){
  const saved=state.posts.find(value=>value.id===post.id);
  const sameChannels=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(id=>typeof id==='string'&&b.includes(id));
  const sameVariants=(a={},b={})=>a!==null&&b!==null&&!Array.isArray(a)&&!Array.isArray(b)&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(id=>Object.hasOwn(b,id)&&typeof a[id]==='string'&&a[id]===b[id]);
  return !!saved&&JSON.stringify(saved.channelMediaItems??null)===JSON.stringify(post.channelMediaItems??null)&&sameChannels(saved.channels,post.channels)&&sameVariants(saved.variantTexts,post.variantTexts)&&saved.mediaItems?.length===post.mediaItems.length&&post.mediaItems.every((item,index)=>{const actual=saved.mediaItems[index];return actual.alt===item.alt&&(!item.id||actual.id===item.id);})&&(!post.scheduledInstant||saved.scheduledInstant===post.scheduledInstant)&&['scheduleBinding','title','tags','text','status','scheduledAt','timeZone','cover'].every(key=>JSON.stringify(saved[key]??null)===JSON.stringify(post[key]??null));
}
async function savePost(status,{delivery=false,review=null,variantMedia=null}={}){
  if(typeof channelMediaUI!=='undefined'&&channelMediaUI?.isOpen)return;
  if(saving||mediaLoading||savedAltEdit)return;
  try{const check=originalPreservationController().status(state,state.posts.find(p=>p.id===editingId));if(check.kind==='blocked'){notify(check.message);return;}}catch{/* Ordinary Save remains available when tab storage is disabled and preservation could not start. */}
  const continueAfterSave=!delivery&&status==='scheduled'&&!!$('#continue-composer')?.checked;
  const advancing=continueAfterSave||delivery;
  const blocked=()=>delivery?deliveryBlocked():continueComposerBlocked();
  if(advancing&&blocked())return;
  const submittedGeneration=advancing?composerGeneration:null;
  if(composerMissingMedia){$('#form-errors').hidden=false;$('#form-errors').textContent='Das Bild aus der Arbeitsfassung fehlt. Wähle es erneut aus oder bestätige bewusst, ohne dieses Bild weiterzuarbeiten.';focusComposerErrors($('#form-errors'));return;}
  const brandScope=typeof composerBrands==='undefined'?null:composerBrands;
  if(brandScope?.binding||brandScope?.busy&&brandScope.id){notify('Marke wird gesichert. Bitte kurz warten.');return}
  const previous=state.posts.find(p=>p.id===editingId),now=new Date().toISOString();
  let initial;try{initial=JSON.parse(initialEditor)}catch{initial={}}
  let tags;try{tags=editedPostLabels(composerLabelState?.tags??previous?.tags,currentComposerRawTags(),composerLabelState?.baseline??initial.tags);}catch(error){$('#composer-actions').open=true;$('#form-errors').hidden=false;$('#form-errors').textContent=error.message;focusComposerErrors($('#form-errors'));return;}
  let timing;try{timing=composerTiming.forSave({status,local:`${$('#post-date').value}T${$('#post-time').value}`,zone:$('#post-zone').value,channels:$$('#composer-channels input:checked').map(i=>i.value)});}catch(error){$('#form-errors').hidden=false;$('#form-errors').textContent=error.message;focusComposerErrors($('#form-errors'));return;}
  if(status==='scheduled'&&previous?.status==='draft')tags=tags.filter(tag=>!proposalLabel(tag));
  const post={...timing,id:editingId||crypto.randomUUID(),title:composerLabelState?.title??previous?.title??'',tags,text:composerBaseText,variantTexts:selectedVariantTexts(composerVariantTexts,$$('#composer-channels input:checked').map(i=>i.value)),channels:$$('#composer-channels input:checked').map(i=>i.value),status,scheduledAt:status==='scheduled'&&$('#post-date').value&&$('#post-time').value?`${$('#post-date').value}T${$('#post-time').value}`:null,timeZone:$('#post-zone').value,mediaItems:typeof composerChannelMedia!=='undefined'&&composerChannelMedia?structuredClone(composerChannelMedia[$$('#composer-channels input:checked')[0]?.value]||[]):composerImages.items,...(typeof composerChannelMedia!=='undefined'&&composerChannelMedia?{channelMediaItems:structuredClone(composerChannelMedia)}:{}),cover:composerCover,createdAt:previous?.createdAt||now,updatedAt:now};
  const errors=validatePost(post);
  if(errors.length){$('#form-errors').hidden=false;$('#form-errors').innerHTML=`<ul>${errors.map(e=>`<li>${esc(e)}</li>`).join('')}</ul>`;focusComposerErrors($('#form-errors'),{errors,post});return;}
  workspaceUI?.beforePostSave();const submittedEditor=editorSnapshot();saving=true;setComposerBusy(true);let success=false;
  try { let posts;if(composerIdeaFingerprint){posts=commitIdeaDraft(state.posts,post,{sourceFingerprint:composerIdeaFingerprint,now,allowedChannels:CHANNELS.map(c=>c.id)});}else{posts=state.posts.filter(p=>p.id!==post.id);posts.push(post);}success=await persist({...state,posts},{requireReceipt:advancing});if(success){
    composerIdeaFingerprint=null;
    if(brandScope?.id&&!brandScope.postId){
      try{await brandScope.bind([post.id])}
      catch{
        // Planner writes have already committed. Do not retry or publish: leave
        // the saved draft open and resolve its actual server assignment afresh.
        editingId=post.id;initialEditor=submittedEditor;
        const text='Beitrag gespeichert. Marke nicht bestätigt. Bitte erneut auswählen.';
        $('#form-errors').hidden=false;$('#form-errors').textContent=text;notify(text);
        composerBrands=brandPicker($('#composer-brand'),{postId:post.id,warn:notify});
        return;
      }
    }
  }}catch(error){$('#form-errors').hidden=false;$('#form-errors').textContent=error.message;notify(error.message);}
  finally { saving=false;setComposerBusy(false); }
  if(!success)focusComposerErrors($('#form-errors'));
  if(success){
    if(typeof padSession!=='undefined'&&padSession?.generation===composerGeneration)homePad.saved(padSession.token);
    composerRestoredWorkspace=false;
    if(advancing&&(composerGeneration!==submittedGeneration||blocked()||!continueSavedPostMatches(post))){
      if(composerGeneration===submittedGeneration){editingId=post.id;initialEditor=submittedEditor;workspaceUI?.retainNewerInput?.();}
      notify(delivery?'Bitte prüfe den gespeicherten Stand vor dem Versand.':'Der Speichervorgang ist beendet. Bitte den gespeicherten Stand prüfen; der nächste Beitrag wurde nicht geöffnet.');return;
    }
    // Defense in depth for delayed events: never close over an unsubmitted edit.
    if(editorSnapshot()!==submittedEditor){editingId=post.id;initialEditor=submittedEditor;workspaceUI?.retainNewerInput?.();notify('Die gesendete Fassung wurde gespeichert. Neuere Änderungen sind noch offen.');return;}
    let workspaceCompleted=false;
    saving=true;setComposerBusy(true);try{workspaceCompleted=await workspaceUI?.afterPostSave();}catch{workspaceCompleted=false;}finally{saving=false;setComposerBusy(false);}
    if(advancing&&composerGeneration!==submittedGeneration){notify('Der Beitrag ist gespeichert. Der neuere Editor bleibt unverändert.');return;}
    if(workspaceCompleted===false||(advancing&&workspaceCompleted!==true)){
      editingId=post.id;initialEditor=submittedEditor;if(editorSnapshot()!==submittedEditor)workspaceUI?.retainNewerInput?.();
      notify('Der Beitrag ist gespeichert. Das Schließen der Arbeitsfassung ist noch nicht bestätigt. Bitte die Sicherung prüfen; den Beitrag nicht erneut speichern.');return;
    }
    if(editorSnapshot()!==submittedEditor){editingId=post.id;initialEditor=submittedEditor;workspaceUI?.retainNewerInput?.();notify('Der Beitrag ist gespeichert. Neuere Eingaben bleiben geöffnet und wurden nicht verworfen.');return;}
    if(delivery){
      if(blocked()||!continueSavedPostMatches(post)){
        editingId=post.id;initialEditor=submittedEditor;
        notify('Prüfe den gespeicherten Beitrag vor dem Versand.');return;
      }
      if(variantMedia){
        if(status!=='draft'||activeTextTarget!==variantMedia.target||!post.channels.includes(variantMedia.target)||
            !variantMedia.current()){
          editingId=post.id;initialEditor=submittedEditor;
          return notify('Entwurf gespeichert. Öffne die Medien im gewünschten Kanal.');
        }
        closeComposer();
        render();
        openComposer(post.id);
        if(editingId!==post.id||!$('#composer').open)return;
        switchTextTarget(variantMedia.target);
        if(!channelMediaUI.open(variantMedia.target))notify('Entwurf gespeichert. Prüfe die Kanalmedien erneut.');
        return;
      }
      closeComposer();
      return openSavedDelivery(post.id,review);
    }
    const fromAccount=view==='connections' && !previous && post.channels.length>0;
    if(fromAccount || previous?.status==='idea'||(status==='draft'&&!post.channels.length)){
      channel=fromAccount && post.channels.length===1 ? post.channels[0] : 'all';
      query='';postTag='';$('#search').value='';
    }
    if(status==='scheduled'){anchor=new Date(`${calendarTime(post,currentZone()).local.slice(0,10)}T12:00`);calendarStatus='all';if(['drafts','ideas'].includes(view))view='calendar';}else view='drafts';
    if(fromAccount){
      view='queue';
      queueMode='plan';
      queueStatus=status==='draft'?'draft':'planned';
    }
    if(continueAfterSave){
      if(composerGeneration!==submittedGeneration||continueComposerBlocked()||!$('#continue-composer').checked){editingId=post.id;initialEditor=submittedEditor;notify('Der Beitrag ist gespeichert. Der Editor bleibt geöffnet.');return;}
      closeComposer();render();openComposer(null,null,false,{channels:[...post.channels],timeZone:post.timeZone});
      $('#variant-announcement').textContent='Beitrag lokal eingeplant. Neuer leerer Beitrag. Bitte einen neuen Termin wählen.';
      notify('Beitrag lokal eingeplant. Der nächste Beitrag ist leer; bitte einen neuen Termin wählen.');return;
    }
    closeComposer();render();notify(previous?.status==='idea'?(status==='draft'?'Deine Idee ist jetzt ein Entwurf.':'Deine Idee ist jetzt im Kalender eingeplant.'):(status==='draft'?'Beitrag als Entwurf gespeichert.':'Beitrag eingeplant. Es wird nichts automatisch veröffentlicht.'));
  }
}
async function archivePostAction(action,id=editingId){
 if(saving||mediaLoading||workspacePlannerReading||workspaceRestoring||!plannerLoaded)return;
 const post=state.posts.find(p=>p.id===id)??(action==='copy'&&view==='archive'?archiveBrowser.page?.posts.find(p=>p.id===id):null);if(!post)return;
 const inComposer=$('#composer').open;
 if(action==='archive'&&(!inComposer||composerRestoredWorkspace||editorSnapshot()!==initialEditor||composerMissingMedia||imageStudio.hasPendingWork)){notify('Änderungen zuerst speichern.');return;}
 if(action==='copy'&&(inComposer||post.status!=='archived'))return;
 const generation=composerGeneration,baseline=inComposer?editorSnapshot():null;let committed=false;
 saving=true;if(inComposer)setComposerBusy(true);
 for(const button of $$('[data-action="copy-archive"]'))button.disabled=true;
 try{
  const result=await store.archiveAction(state,{postId:id,action});
  state=normalizeState(result.state);committed=true;
  if(inComposer&&generation===composerGeneration&&baseline===editorSnapshot())closeComposer();
  else if(inComposer)workspaceUI?.retainNewerInput?.();
  view=action==='copy'?'drafts':'archive';render();notify(action==='copy'?'Neuer Entwurf gespeichert.':'Archiviert.');
  if(action==='copy'){saving=false;openComposer(result.copyId);}
 }catch(error){notify(committed?'Gespeichert. Ansicht neu laden.':error.message||'Archivaktion nicht bestätigt. Neu laden.');}
 finally{saving=false;if(inComposer)setComposerBusy(false);for(const button of $$('[data-action="copy-archive"]'))button.disabled=false;}
}
async function deleteHomePost(id){
  if(saving||view!=='home'||!plannerLoaded||document.querySelector('dialog[open]'))return;
  const post=state.posts.find(item=>item.id===id&&item.status==='scheduled');
  if(!post)return;
  const title=post.title?.trim()||displayTitle(post);
  const scope=post.channels.length>1?' für alle '+post.channels.length+' Kanäle':'';
  if(!window.confirm(`„${title}“${scope} aus Takt löschen?\n\nBereits veröffentlichte Beiträge und direkt bei Plattformen geplante Termine bleiben bestehen.`))return;
  saving=true;
  try{
    if(await persist({...state,posts:state.posts.filter(item=>item.id!==id)})){
      notify('Beitrag aus Takt gelöscht.',()=>restoreDeletedPost(post));
      $('#toast-undo').focus({preventScroll:true});
    }
  }finally{saving=false;}
}

async function deletePost(){
  if(saving)return;const post=state.posts.find(p=>p.id===editingId);if(!post)return;
  const deletingEditor=editorSnapshot();workspaceUI?.beforePostSave();saving=true;setComposerBusy(true);let success=false;
  try {success=await persist({...state,posts:state.posts.filter(p=>p.id!==post.id)});}finally{saving=false;setComposerBusy(false);}
  if(success){saving=true;setComposerBusy(true);try{await workspaceUI?.afterPostSave();}finally{saving=false;setComposerBusy(false);}if(editorSnapshot()!==deletingEditor){editingId=null;composerIdeaFingerprint=null;workspaceUI?.retainNewerInput?.();notify('Der Beitrag wurde gelöscht. Neuere Eingaben bleiben als noch ungespeicherte neue Kopie geöffnet.');return;}closeComposer();notify('Beitrag gelöscht.',()=>restoreDeletedPost(post));}
}
let originalPreservation=null;
function originalPreservationController(){
 if(!originalPreservation)originalPreservation=createOriginalPreservation({storage:window.sessionStorage,save:next=>store.save(normalizeState(next))});
 return originalPreservation;
}
function isPreservedOriginalCopy(id){try{return originalPreservationController().isOriginalCopy(state,id);}catch{return false;}}
function preservedOriginalLink(){
 try{const found=originalPreservationController().historical(state,editingId);return found?` <button type="button" class="button subtle" data-action="open-preserved-original" data-original-id="${esc(found.copyId)}">Entwurf vor dem Kürzen öffnen</button>`:'';}catch{return '';}
}
async function preserveVideoOriginal(){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
 if(saving||mediaLoading||savedAltEdit)return;
 const output=$('#preserve-original-status');
 const report=message=>{if(output)output.textContent=message;notify(message);};
 let flow;try{flow=originalPreservationController();}catch{report('Sicherung nicht gestartet: Browser-Speicher nicht verfügbar.');return;}
 const post=state.posts.find(p=>p.id===editingId),generation=composerGeneration;
 const context={state,post,clean:editorSnapshot()===initialEditor,restored:composerRestoredWorkspace,busy:false};
 saving=true;setComposerBusy(true);
 try{
  const result=await flow.preserve(context);
  // Verified commit precedes UI work. A render failure must never invite another write.
  state=normalizeState(result.state);if(generation===composerGeneration)composerSavedRevision=state.revision;
  try{render();}catch{}
  if(generation===composerGeneration&&$('#composer').open){
   const status=$('#preserve-original-status');if(status){status.textContent='Original als eigener Entwurf gespeichert. ';const link=document.createElement('button');link.type='button';link.className='button subtle';link.textContent='Entwurf vor dem Kürzen öffnen';link.dataset.action='open-preserved-original';link.dataset.originalId=result.copyId;status.append(link);}
  }
  notify('Original als eigener Entwurf gespeichert. Das aktuelle Video bleibt geöffnet.');
 }catch(error){report(error.message||'Speicherstatus unklar. Bitte neu laden.');}
 finally{saving=false;setComposerBusy(false);}
}
function openPreservedOriginal(id){
 if(saving||mediaLoading)return;
 if(editorSnapshot()!==initialEditor){notify('Aktuelle Änderungen zuerst speichern oder verwerfen.');return;}
 if(!state.posts.some(p=>p.id===id))return;
 closeComposer();openComposer(id);
}
async function duplicatePost(){
  if(saving||mediaLoading)return;const warn=message=>{notify(message);$('#form-errors').textContent=message;$('#form-errors').hidden=false;focusComposerErrors($('#form-errors'));};const post=state.posts.find(p=>p.id===editingId);if(!post)return;
  // A restored workspace has its own clean baseline, but is not the saved post copied below.
  if(composerRestoredWorkspace){warn('Speichere die wiederaufgenommene Arbeitsfassung zuerst als Beitrag, bevor du sie duplizierst.');return;}
  const duplicatingEditor=editorSnapshot();
  if(duplicatingEditor!==initialEditor){warn('Speichere deine Änderungen, bevor du den Beitrag duplizierst.');return;}
  const copy={...duplicateTaktDraft(post,{id:crypto.randomUUID()}),title:post.title||'',tags:[...(post.tags||[])]};
  saving=true;setComposerBusy(true);let success=false;
  try{success=await persist({...state,posts:[...state.posts,copy]});}finally{saving=false;setComposerBusy(false);}
  if(success){
    if(editorSnapshot()!==duplicatingEditor){workspaceUI?.retainNewerInput?.();warn('Eine Kopie der gespeicherten Fassung wurde als Entwurf gespeichert. Deine neueren Eingaben bleiben im ursprünglichen Beitrag geöffnet.');return;}
    closeComposer();view='drafts';render();notify('Eine Kopie wurde als Entwurf gespeichert.');openComposer(copy.id);
  }
}
function draftSplitContext(){
  const workspace=workspaceUI?.controller?.snapshot;
  return {state,postId:editingId,revision:store.plannerRevision,savedRevision:composerSavedRevision,editor:editorSnapshot(),initialEditor,
    open:$('#composer').open,busy:saving||splitPending||splitNeedsReload||workspacePlannerReading||workspaceRestoring||!plannerLoaded||typeof store.splitDraft!=='function',
    restored:composerRestoredWorkspace,localWorkspace:(!(workspace?.unsupportedMedia&&!workspace?.pendingWrite&&!workspace?.workspace)&&(!!workspaceUI?.hasUnsavedLocalInput||!!workspace?.localOnly))||!!workspace?.workspace||workspace?.phase==='checking',
    pendingMedia:mediaLoading||composerMissingMedia||!!composerImages.items.some(item=>item.dataUrl)||imageStudio.hasPendingWork||!!document.querySelector('dialog[open]:not(#composer):not(#channel-split-dialog)')};
}
function updateDraftSplitAvailability(){
  const button=$('#split-draft');if(!button)return;
  button.hidden=!splitDraftEligible(draftSplitContext());button.disabled=saving||splitPending;
}
function closeDraftSplit(){
  if(splitPending)return false;
  splitPreview=null;splitToken++;
  const wasOpen=$('#channel-split-dialog').open;
  if(wasOpen)$('#channel-split-dialog').close();
  if(wasOpen&&$('#composer').open){updateDraftSplitAvailability();const button=$('#split-draft');if(!button.hidden&&!button.disabled)button.focus();else $('#post-text').focus();}
  return true;
}
function openDraftSplit(){
  if(splitPending||$('#channel-split-dialog').open)return;
  const preview=prepareDraftSplit(draftSplitContext(),{generation:composerGeneration,token:++splitToken});
  if(!preview){updateDraftSplitAvailability();return;}
  splitPreview=preview;
  $('#channel-split-count').textContent=`${preview.channels.length} einzelne Entwürfe`;
  $('#channel-split-channels').textContent=preview.channels.map(id=>CHANNELS.find(c=>c.id===id)?.name||id).join(' · ');
  $('#channel-split-confirm').dataset.splitToken=String(preview.token);
  $('#channel-split-confirm').disabled=false;$('#channel-split-cancel').disabled=false;
  $('#channel-split-dialog').showModal();$('#channel-split-cancel').focus();
}
function retainSplitInput(){
  // The old multi-channel form must not overwrite the first new single-channel draft.
  editingId=null;composerIdeaFingerprint=null;composerRestoredWorkspace=true;initialEditor='';
  workspaceUI?.retainNewerInput?.();
  notify('Entwürfe aufgeteilt. Neuere Eingaben bleiben als ungespeicherte neue Kopie geöffnet.');
}
async function confirmDraftSplit(token){
  if(splitPending||!$('#channel-split-dialog').open)return;
  const preview=splitPreview;
  if(!draftSplitMatches(preview,draftSplitContext(),{generation:composerGeneration,token:Number(token)})){
    closeDraftSplit();notify('Der Entwurf wurde geändert. Bitte erneut prüfen.');return;
  }
  // Consume this confirmation before the first await. Closing/reopening cannot reuse it.
  splitPreview=null;splitPending=true;saving=true;setComposerBusy(true);
  $('#channel-split-confirm').disabled=true;$('#channel-split-cancel').disabled=true;
  $('#channel-split-dialog').setAttribute('aria-busy','true');workspaceUI?.beforePostSave();
  let success=false,completionFailed=false;
  try{
    let saved;
    try{saved=await store.splitDraft(structuredClone(state),{postId:preview.postId});success=true;}
    catch(error){
      // Even a rejection requires a fresh load before another split in this session.
      splitNeedsReload=true;
      const message=error?.code==='REVISION_CONFLICT'?'Die Planung wurde inzwischen geändert. Eingabe bleibt erhalten. Bitte neu laden.':error?.message||'Aufteilen nicht bestätigt. Bitte vor weiteren Änderungen neu laden.';
      $('#form-errors').hidden=false;$('#form-errors').textContent=message;notify(message);
    }
    if(success){
      try{
        state=normalizeState(saved);render();
        if(composerGeneration===preview.generation&&$('#composer').open&&editorSnapshot()===preview.editor)await workspaceUI?.afterPostSave();
      }catch{
        // A UI/secondary-workspace failure cannot turn an acknowledged commit into
        // a failed write or authorize a second split. Keep every current input.
        completionFailed=true;splitNeedsReload=true;
      }
    }
  }finally{
    splitPending=false;saving=false;setComposerBusy(false);$('#channel-split-dialog').setAttribute('aria-busy','false');
    closeDraftSplit();updateDraftSplitAvailability();
  }
  if(completionFailed){
    if(composerGeneration===preview.generation&&$('#composer').open){editingId=null;composerIdeaFingerprint=null;composerRestoredWorkspace=true;initialEditor='';workspaceUI?.retainNewerInput?.();}
    const message='Entwürfe gespeichert. Ansicht oder Arbeitsfassung konnte nicht abgeschlossen werden. Eingaben bleiben erhalten. Bitte neu laden.';
    $('#form-errors').hidden=false;$('#form-errors').textContent=message;notify(message);focusComposerErrors($('#form-errors'));return;
  }
  if(!success){focusComposerErrors($('#form-errors'));return;}
  if(composerGeneration!==preview.generation||!$('#composer').open)return;
  if(editorSnapshot()!==preview.editor){retainSplitInput();return;}
  closeComposer();view='drafts';channel='all';query='';postTag='';$('#search').value='';render();notify('Entwürfe nach Kanälen aufgeteilt.');
}
function showInfo(title,html){$('#info-title').textContent=title;$('#info-content').innerHTML=html;hydrateIcons($('#info-content'));if(!$('#info-dialog').open)$('#info-dialog').showModal()}
function showChannels(){showInfo('Deine Planungsziele',`${CHANNELS.map(c=>`<div class="info-channel">${platform(c.id)}<span><strong>${c.name}</strong><small>${esc(c.handle)}</small></span><span class="demo-chip">${c.id==='mastodon'?'Planungsziel':'Beispielprofil'}</span></div>`).join('')}`)}
function showSettings(){const cloud=config.storageMode==='server'&&!localFallback;showInfo('Einstellungen',`${cloud?'':'<p role="status">Speicher nicht verfügbar.</p>'}<div class="account-settings"><label for="settings-timezone">${icon("clock")}Zeitzone</label><div class="settings-time"><select id="settings-timezone" class="settings-zone" aria-label="Standardzeitzone"></select><button type="button" class="button primary" data-action="save-timezone" aria-label="Zeitzone speichern">${icon("check")}Speichern</button></div>${defaultTimeZone()!==currentZone()&&isTimeZone(defaultTimeZone())?`<button type="button" class="button quiet" id="device-zone">${icon("clock")}Gerätezeit · ${esc(defaultTimeZone())}</button>`:''}<div class="settings-links"><button type="button" class="button quiet" data-action="connections" aria-label="Verbindungen ansehen">${icon("link")}Verbindungen${icon("chevron-right")}</button><button type="button" class="button quiet" data-ai-settings>${icon("sparkles")}OpenAI${icon("chevron-right")}</button><a class="button quiet" href="/automation.html">${icon("layers")}MCP &amp; API${icon("chevron-right")}</a></div><details class="settings-transfer"><summary>Import und Export</summary><div class="settings-actions"><button class="button subtle" data-action="export">${icon('download')}Planung exportieren</button><button class="button subtle" data-action="import-planning">${icon("folder")}Planung importieren</button></div></details></div>`);populateZoneSelect($('#settings-timezone'),currentZone());
 const device=$('#device-zone');
 if(device)device.onclick=()=>{
   $('#settings-timezone').value=defaultTimeZone();
   $('#settings-timezone').focus();
 };
}
function showHelp(){
  const modifier=/Mac|iPad|iPhone/.test(navigator.platform)?'⌘':'Strg';
  const shortcut=(label,...keys)=>`<li><span>${label}</span><span>${keys.map(k=>`<kbd>${k}</kbd>`).join('')}</span></li>`;
  showInfo('Tastenkürzel',`<ul class="keyboard-list">
    ${shortcut(view==='ideas'?'Neue Idee':'Neuer Beitrag','N')}
    ${$('#search').getClientRects().length?shortcut('In dieser Ansicht suchen','/'):''}
    ${shortcut('Schnellsuche',modifier,'K')}
    ${$('.aid-launch')?shortcut('Takt KI',modifier,'⇧','K'):''}
    ${shortcut('Dialog schließen','Esc')}
    </ul><h3>Kalender</h3><ul class="keyboard-list">
    ${shortcut('Heute','T')}
    ${shortcut('Zurück oder weiter','←','→')}
    ${shortcut('Tag, Woche, Monat','D','W','M')}
  </ul>`);
}
function exportData(){
 if(typeof store!=='undefined'&&store.archiveCount>0){
   if(exportData.pending)return;
   exportData.pending=true;
   const source=state;
   notify('Archiv wird für den Export geladen …');
   return includeArchivedPosts(source,store).then(complete=>{
     if(source!==state)throw Error();
     offerExport(complete);
   }).catch(()=>notify('Export abgebrochen. Bitte Planung neu laden und erneut versuchen.'))
     .finally(()=>{exportData.pending=false;});
 }
 offerExport(state);
}
function offerExport(plan){
 const prepared=preparePlanningExport(plan),filename=`takt-planung-${dateKey(new Date())}.json`;
 const download=()=>{const blob=new Blob([prepared.text],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Planung exportiert. Kein vollständiges Backup: Medien-Dateien, Arbeitsfassungen und Kontozugriffe sind nicht enthalten.')};
 if(prepared.importable){download();return;}
 showInfo('Nur Export',`<p>Diese Datei lässt sich nicht wieder importieren.</p><details><summary>Grund anzeigen</summary><p>${esc(prepared.reason)}</p></details><div class="settings-actions"><button type="button" class="button subtle" data-action="close-info">Abbrechen</button><button type="button" class="button primary" id="download-planning-export">Trotzdem herunterladen</button></div>`);
 $('#info-content [data-action="close-info"]').focus();
 $('#download-planning-export').onclick=event=>{if(!$('#info-dialog').open||event.currentTarget.disabled)return;event.currentTarget.disabled=true;download();$('#info-dialog').close();};
}
async function saveTimezone(){const timezone=$('#settings-timezone').value;if(!isTimeZone(timezone))return;if(await persist({...state,settings:{...state.settings,timezone}})){$('#info-dialog').close();notify(`Zeitzone für neue Beiträge: ${timezone}`)}}
function canChooseSavedText(){return !saving&&!mediaLoading&&!workspacePlannerReading&&!workspaceRestoring&&!splitPending&&$('#composer').open&&!$('#post-text').disabled&&!$('#post-text').readOnly&&!document.querySelector('dialog[open]:not(#composer):not(#saved-text-picker):not(#post-template-picker)');}
function openSavedTexts(mode='saved'){
  if(!canChooseSavedText()||savedTextPicker?.isOpen||postTemplatePicker?.isOpen)return;
  const input=$('#post-text'),target=activeTextTarget,name=CHANNELS.find(channel=>channel.id===target)?.name;
  if(target!=='base'&&!editorPost().channels.includes(target))return;
  savedTextTarget={generation:composerGeneration,editor:editorSnapshot(),target,value:input.value,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,scrollTop:input.scrollTop,scrollLeft:input.scrollLeft,applied:false,
    label:`${target==='base'?'Basistext':`${name} · Eigener Text`} · ${input.selectionStart===input.selectionEnd?'An Textposition einfügen':'Nach Auswahl einfügen'}`};
  if(!(mode==='template'?postTemplatePicker:savedTextPicker).open(savedTextTarget))savedTextTarget=null;
}
function applySavedText(selected,origin){
  const text=resolveSavedText(state,selected,CHANNELS,{available:plannerLoaded&&!localFallback}).replace(/\r\n?/g,'\n');
  return applyComposerText(text,origin);
}
function applyComposerText(text,origin){
  if(!canChooseSavedText()||!origin||origin!==savedTextTarget||origin.applied||origin.generation!==composerGeneration||origin.target!==activeTextTarget||origin.editor!==editorSnapshot()||origin.value!==$('#post-text').value||origin.start!==$('#post-text').selectionStart||origin.end!==$('#post-text').selectionEnd||origin.direction!==$('#post-text').selectionDirection)throw Error('Der Editor hat sich geändert. Öffne die Auswahl erneut.');
  // Keep the saved source/identity raw; textarea insertion uses LF line endings.
  const next=insertSavedText(origin.value,text,origin.end),input=$('#post-text');
  const previousVariants=composerVariantTexts,previousBase=composerBaseText;
  try{
    input.setRangeText(text,origin.end,origin.end,'select');
    if(input.value!==next.text)throw Error('Text insertion failed.');
    if(origin.target==='base')composerBaseText=input.value;else composerVariantTexts={...composerVariantTexts,[origin.target]:input.value};
    renderPreview();origin.applied=true;origin.start=next.start;origin.end=next.end;origin.direction='forward';
    return true;
  }catch{
    composerBaseText=previousBase;composerVariantTexts=previousVariants;input.value=origin.value;input.setSelectionRange(origin.start,origin.end,origin.direction);
    try{renderPreview()}catch{}
    throw Error('Der Text konnte nicht eingefügt werden. Dein bisheriger Text bleibt erhalten.');
  }
}
function closeSavedTexts(origin,{restoreFocus}){
  if(!origin||origin!==savedTextTarget)return;
  savedTextTarget=null;
  if(!restoreFocus||origin.generation!==composerGeneration||!$('#composer').open||activeTextTarget!==origin.target)return;
  const input=$('#post-text');
  if(input.disabled)return;
  // Only restore the old range if no newer editor input has replaced it.
  if(origin.applied||origin.editor===editorSnapshot()&&origin.value===input.value){input.setSelectionRange(origin.start,origin.end,origin.direction);input.scrollTop=origin.scrollTop;input.scrollLeft=origin.scrollLeft;}
  input.focus({preventScroll:true});
}
function canChooseSavedImage(){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;if(savedAltEdit)return false;return !saving&&!mediaLoading&&!workspacePlannerReading&&$('#composer').open&&!document.querySelector('dialog[open]:not(#composer):not(#saved-image-picker):not(.ai-desk)');}
function openSavedImages(selection=null){
  if(!canChooseSavedImage()||savedImagePicker?.isOpen)return;
  savedImageTarget={ticket:composerImages.ticket('add'),generation:composerGeneration,media:composerMedia,mediaState:composerMedia?{...composerMedia}:null,cover:composerCover,missing:composerMissingMedia};
  if(selection)return applySavedImage(selection);
  savedImagePicker.open({intent:savedImageTarget.ticket.intent,remaining:10-composerImages.length});
}
async function applySavedImage(selected,{signal}={}){
  const origin=savedImageTarget;
  if(!plannerLoaded||localFallback||!canChooseSavedImage()||!origin||signal?.aborted)throw Error('Der Editor ist nicht mehr für diese Bildauswahl verfügbar. Öffne die Auswahl erneut.');
  const unchanged=()=>composerImages.current(origin.ticket)&&origin===savedImageTarget&&origin.generation===composerGeneration&&composerMedia===origin.media&&Object.keys(composerMedia||{}).length===Object.keys(origin.mediaState||{}).length&&Object.entries(origin.mediaState||{}).every(([key,value])=>composerMedia?.[key]===value)&&composerCover===origin.cover&&composerMissingMedia===origin.missing&&$('#composer').open&&!signal?.aborted;
  if(!unchanged())throw Error('Der Beitrag oder sein Bild wurde inzwischen geändert. Öffne die Auswahl erneut.');
  const selection=(Array.isArray(selected)?selected:[selected]).map(item=>({...item}));
  if(!selection.length||selection.length>(origin.ticket.intent==='add'?10-composerImages.length:1)||new Set(selection.map(item=>item?.id)).size!==selection.length)throw Error('Ungültige Bildauswahl.');
  const resolveAll=()=>{
    const existing=new Set(composerImages.rows.filter(row=>origin.ticket.intent!=='replace'||row.key!==origin.ticket.target).map(row=>row.media?.id).filter(id=>typeof id==='string'));
    if(selection.some(item=>existing.has(item.id)))throw Error('Dieses Bild ist bereits im Beitrag enthalten.');
    return selection.map(item=>resolveSavedImage({...state,galleryImages:globalThis.TaktStore?.galleryImages},item,{available:plannerLoaded&&!localFallback}));
  };
  const media=resolveAll(),session=composerGeneration,generation=++mediaGeneration;
  const current=()=>session===composerGeneration&&generation===mediaGeneration;
  const previousImages=composerImages.checkpoint();let adopted=null,committed=false;mediaLoading=true;updateSaveAvailability();
  try{
    for(const item of media){
      if(!current()||!unchanged()||saving)throw Error('Die Bildauswahl wurde inzwischen geändert.');
      resolveAll();
      await decodeSavedImage(item,{signal});
      if(!current()||!unchanged()||saving)throw Error('Die Bildauswahl wurde inzwischen geändert.');
      resolveAll();
    }
    if(!current()||!unchanged()||saving)throw Error('Die Bildauswahl wurde inzwischen geändert.');
    await prepareMediaCommit(origin.ticket);if(!current()||!unchanged()||saving)throw Error('Die Bildauswahl wurde inzwischen geändert.');adopted=resolveAll();composerMedia=origin.ticket.intent==='add'?composerImages.commitMany(origin.ticket,adopted):composerImages.commit(origin.ticket,adopted[0]);committed=true;composerCover=null;composerMissingMedia=false;$('#workspace-missing-media').hidden=true;
    renderMediaEditor();renderPreview();workspaceUI?.captureChanged();
    notify('Gespeichertes Bild übernommen. Speichere den Beitrag, um die Auswahl zu behalten.');
    return true;
  }catch{
    if(committed&&current()&&composerImages.rollback(previousImages)){
      composerMedia=composerImages.selected;composerCover=origin.cover;composerMissingMedia=origin.missing;$('#workspace-missing-media').hidden=!composerMissingMedia;
      try{renderMediaEditor();}catch{}try{renderPreview();}catch{}try{workspaceUI?.captureChanged();}catch{}
    }
    throw Error('Das Bild konnte nicht übernommen werden. Die bisherige Auswahl bleibt erhalten. Öffne die Auswahl bei Bedarf erneut.');
  }finally{if(current()){mediaLoading=false;updateSaveAvailability();}}
}
function cancelSavedAlt(render=true){
  const edit=savedAltEdit;if(!edit)return;savedAltEdit=null;edit.controller.abort();mediaGeneration++;mediaLoading=false;updateSaveAvailability();
  if(render){renderMediaEditor();$('#media-alt')?.focus();}
}
function openSavedAlt(){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
  if(savedAltEdit||saving||mediaLoading||!$('#composer').open||!imageAltIsReadOnly(composerMedia))return;
  savedAltEdit={ticket:composerImages.ticket('replace'),media:composerMedia,identity:JSON.stringify(composerMedia),session:composerGeneration,controller:new AbortController(),pending:false};
  const field=$('#media-alt');field.parentElement.querySelector('label').textContent='Alternativtext';field.readOnly=false;field.maxLength=500;field.setAttribute('aria-label','Bildbeschreibung ändern');
  const actions=document.createElement('div');actions.id='saved-alt-actions';actions.innerHTML='<button type="button" class="button subtle" data-action="cancel-saved-alt">Abbrechen</button><button type="button" class="button primary" data-action="apply-saved-alt">Übernehmen</button><span id="saved-alt-error" role="alert"></span>';
  field.parentElement.append(actions);$('#media-editor [data-action="edit-saved-alt"]').hidden=true;updateSaveAvailability();field.focus();
}
async function applySavedAlt(){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
  const edit=savedAltEdit;if(!edit||edit.pending||saving||mediaLoading)return;
  const alt=$('#media-alt').value;
  if(alt===edit.media.alt){cancelSavedAlt();return;}
  const current=()=>composerImages.current(edit.ticket)&&savedAltEdit===edit&&composerGeneration===edit.session&&composerMedia===edit.media&&JSON.stringify(composerMedia)===edit.identity&&$('#composer').open&&!edit.controller.signal.aborted;
  if(!current()){cancelSavedAlt();return;}
  edit.pending=true;mediaLoading=true;updateSaveAvailability();$('#media-alt').readOnly=true;$('#saved-alt-actions [data-action="apply-saved-alt"]').disabled=true;
  try{
    const file=await copySavedImage(edit.media,alt,{signal:edit.controller.signal});
    if(!current())return;
    if(!await readMedia(file,alt,current,edit.ticket))throw Error('Die Beschreibung konnte nicht übernommen werden.');
    if(savedAltEdit===edit){savedAltEdit=null;edit.controller.abort();mediaLoading=false;updateSaveAvailability();}
  }catch(error){if(current()){if($('#saved-alt-error'))$('#saved-alt-error').textContent=error.message||'Die Beschreibung konnte nicht übernommen werden.';}}
  finally{if(savedAltEdit===edit){edit.pending=false;mediaLoading=false;updateSaveAvailability();$('#media-alt').readOnly=false;const button=$('#saved-alt-actions [data-action="apply-saved-alt"]');if(button)button.disabled=false;}}
}
// Reads never renew a ticket: outside edits must invalidate an open studio.
function imageStudioSnapshot(){
  if(imageStudioGeneration!==composerGeneration||!$('#composer').open||!composerImages.current(imageStudioTicket)||composerMedia!==imageStudioTarget)return null;
  return {items:composerImages.rows,key:composerImages.selectedKey};
}
function selectStudioImage(key){
  if(saving||mediaLoading||!imageStudioSnapshot())return false;
  if(!composerImages.rows.some(row=>row.key===key))return false;
  if(key===composerImages.selectedKey)return true;
  // Preserve media references as well as position if rendering the selection fails.
  const checkpoint=composerImages.checkpoint();checkpoint.rows=composerImages.rows;
  if(!composerImages.select(key))return false;
  try{
    composerMedia=composerImages.selected;renderMediaEditor();renderPreview();
    imageStudioTicket=composerImages.ticket('replace');imageStudioTarget=composerMedia;
    return true;
  }catch{
    if(composerImages.rollback(checkpoint)){
      composerMedia=composerImages.selected;imageStudioTicket=composerImages.ticket('replace');imageStudioTarget=composerMedia;
      try{renderMediaEditor();}catch{}try{renderPreview();}catch{}
    }
    return false;
  }
}
function openImageStudio(edit=false){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
  if(savedAltEdit||saving||mediaLoading||!$('#composer').open)return;
  if(composerImages.items.some(isVideoMedia)){notify('Entferne zuerst das Video, bevor du Bilder hinzufügst.');return;}
  imageStudioTicket=composerImages.ticket(edit?'replace':'add');imageStudioTarget=composerMedia;imageStudioGeneration=composerGeneration;
  return imageStudio.open(edit?composerMedia:null,{carousel:edit});
}
async function applyEditedImage(file,alt,options={}){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
  // Capture before any asynchronous work; a later selection must not redirect an apply.
  const ticket=imageStudioTicket,target=imageStudioTarget,session=imageStudioGeneration;
  const current=()=>imageStudioTicket===ticket&&composerImages.current(ticket)&&session===composerGeneration&&composerMedia===target&&$('#composer').open;
  if(saving||mediaLoading||!current())throw Error('Der Beitrag oder sein Bild wurde inzwischen geändert. Öffne den Bildeditor erneut.');
  if(options.unchanged&&ticket.intent==='replace'&&target){
    if(alt===target.alt)return;
    if(typeof alt!=='string'||alt.length>500)throw Error('Die Bildbeschreibung darf höchstens 500 Zeichen haben.');
    if(imageAltIsReadOnly(target)){
      // Saved bytes stay untouched. Only a local byte-identical copy is prepared.
      const generation=++mediaGeneration;mediaLoading=true;updateSaveAvailability();
      try{
        file=await copySavedImage(target,alt);
        if(!current()||generation!==mediaGeneration)throw Error('Der Beitrag oder sein Bild wurde inzwischen geändert. Öffne den Bildeditor erneut.');
      }finally{if(session===composerGeneration&&generation===mediaGeneration){mediaLoading=false;updateSaveAvailability();}}
    }else{
      const previousImages=composerImages.checkpoint();previousImages.rows=composerImages.rows;let committed=false;
      try{composerMedia=composerImages.commit(ticket,{...target,alt});committed=true;renderMediaEditor();renderPreview();workspaceUI?.captureChanged();}
      catch(error){
        if(committed&&imageStudioTicket===ticket&&session===composerGeneration&&composerImages.rollback(previousImages)){
          composerMedia=composerImages.selected;imageStudioTicket=composerImages.ticket('replace');imageStudioTarget=composerMedia;
          try{renderMediaEditor();}catch{}try{renderPreview();}catch{}try{workspaceUI?.captureChanged();}catch{}
        }
        throw error;
      }
      if(imageStudioTicket===ticket&&session===composerGeneration){imageStudioTicket=composerImages.ticket('replace');imageStudioTarget=composerMedia;}
      return;
    }
  }
  const rolledBack=()=>{if(imageStudioTicket===ticket&&session===composerGeneration&&composerMedia===target){imageStudioTicket=composerImages.ticket('replace');imageStudioTarget=composerMedia;}};
  if(!current()||!await readMedia(file,alt,current,ticket,rolledBack))throw Error('Das Bild konnte nicht übernommen werden. Die bisherige Auswahl bleibt unverändert.');
  // Only an acknowledged commit renews the target for subsequent carousel edits.
  if(imageStudioTicket===ticket&&session===composerGeneration){imageStudioTicket=composerImages.ticket('replace');imageStudioTarget=composerMedia;}
}
async function prepareMediaCommit(ticket){if(!composerImages.current(ticket))throw Error('Die Bildauswahl wurde inzwischen geändert.');if(ticket.intent==='add'&&composerImages.length>=10)throw Error('Ein Beitrag erlaubt höchstens 10 Bilder.');if(!composerImages.current(ticket))throw Error('Die Bildauswahl wurde inzwischen geändert.');}
function invalidatePendingImageBatch(){
  if(mediaBatchGeneration!==mediaGeneration)return;
  mediaBatchGeneration=null;mediaGeneration++;mediaLoading=false;updateSaveAvailability();updateDraftSplitAvailability();
}
async function readMediaBatch(files,initialAlt=''){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
  // Snapshot synchronously: resetting the input or a later picker cannot change this batch.
  const selected=Array.from(files||[]);
  if(!selected.length||saving)return false;
  cancelSavedAlt();
  const ticket=composerImages.ticket('add'),checkpoint=composerImages.checkpoint();
  const previousCover=composerCover,previousMissingMedia=composerMissingMedia;
  const session=composerGeneration,generation=++mediaGeneration;
  const active=()=>session===composerGeneration&&generation===mediaGeneration&&$('#composer').open;
  const current=()=>active()&&composerImages.current(ticket);
  let committed=false;mediaBatchGeneration=generation;
  mediaLoading=true;updateSaveAvailability();updateDraftSplitAvailability();
  try{
    const items=await prepareImageBatch(selected,{count:composerImages.length,current});
    if(!items||!current())return false;
    if(initialAlt&&items.length===1)items[0]={...items[0],alt:initialAlt};
    composerMedia=composerImages.commitMany(ticket,items);committed=true;
    composerCover=null;composerMissingMedia=false;$('#workspace-missing-media').hidden=true;
    renderMediaEditor();renderPreview();$('#media-alt')?.focus();
    return true;
  }catch(error){
    if(active()){
      if(committed&&composerImages.rollback(checkpoint)){
        composerMedia=composerImages.selected;composerCover=previousCover;composerMissingMedia=previousMissingMedia;
        $('#workspace-missing-media').hidden=!composerMissingMedia;
        try{renderMediaEditor();}catch{}try{renderPreview();}catch{}
      }
      if(committed||composerImages.current(ticket))notify(error.message||'Die Bilder konnten nicht hinzugefügt werden.');
    }
    return false;
  }finally{if(active()){mediaBatchGeneration=null;mediaLoading=false;updateSaveAvailability();updateDraftSplitAvailability();}}
}
async function readMedia(file,alt='',stillCurrent=()=>true,ticket=composerImages.ticket('add'),onRollback=()=>{}){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
  if(!file||saving)return false;
  const previousImages=composerImages.checkpoint(),previousMedia=composerMedia,previousCover=composerCover,previousMissingMedia=composerMissingMedia;previousImages.rows=composerImages.rows;let committed=false;
  const session=composerGeneration,generation=++mediaGeneration;
  const active=()=>session===composerGeneration&&generation===mediaGeneration&&$('#composer').open;
  mediaLoading=false;updateSaveAvailability();
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){notify('Bitte wähle ein JPG-, PNG- oder WebP-Bild.');return false;}
  if(!Number.isFinite(file.size)||file.size<=0||file.size>PLANNER_IMAGE_BYTES){notify('Bitte wähle ein Bild mit höchstens 8 MiB.');return false;}
  if(typeof alt!=='string'||alt.length>500){notify('Die Bildbeschreibung darf höchstens 500 Zeichen haben.');return false;}
  mediaLoading=true;updateSaveAvailability();
  try{
    const dataUrl=await new Promise((resolve,reject)=>{
      const reader=new FileReader();let settled=false;
      const finish=(error,abort=false)=>{if(settled)return;settled=true;clearTimeout(timer);reader.onload=null;reader.onerror=null;reader.onabort=null;if(abort){try{reader.abort?.();}catch{}}error?reject(error):resolve(reader.result);};
      const timer=setTimeout(()=>finish(Error('Das Bild konnte nicht rechtzeitig gelesen werden.'),true),15000);
      reader.onload=()=>finish();reader.onerror=()=>finish(Error('Das Bild konnte nicht gelesen werden.'));reader.onabort=()=>finish(Error('Dateiauswahl wurde abgebrochen.'));
      try{reader.readAsDataURL(file);}catch(error){finish(error);}
    });
    if(!active()||!stillCurrent()||!composerImages.current(ticket))return false;
    await new Promise((resolve,reject)=>{
      const img=new Image();let settled=false;
      const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);img.onload=null;img.onerror=null;if(error){img.src='';reject(error);}else resolve();};
      const timer=setTimeout(()=>finish(Error('Das Bild konnte nicht rechtzeitig geladen werden.')),15000);
      img.onload=()=>finish(!Number.isInteger(img.naturalWidth)||!Number.isInteger(img.naturalHeight)||img.naturalWidth<=0||img.naturalHeight<=0||img.naturalWidth>16384||img.naturalHeight>16384||img.naturalWidth*img.naturalHeight>40_000_000?Error('Dieses Bild ist zu groß oder kann nicht gelesen werden.'):null);img.onerror=()=>finish(Error('Dieses Bild konnte nicht geladen werden.'));
      try{img.src=dataUrl;}catch(error){finish(error);}
    });
    if(!active()||!stillCurrent()||!composerImages.current(ticket))return false;
    await prepareMediaCommit(ticket);if(!active()||!stillCurrent())return false;composerMedia=composerImages.commit(ticket,{dataUrl,name:file.name,type:file.type,alt});committed=true;composerCover=null;composerMissingMedia=false;$('#workspace-missing-media').hidden=true;renderMediaEditor();renderPreview();workspaceUI?.captureChanged();$('#media-alt').focus();return true;
  }catch(error){if(active()){if(committed&&composerImages.rollback(previousImages)){composerMedia=composerImages.selected;composerCover=previousCover;composerMissingMedia=previousMissingMedia;$('#workspace-missing-media').hidden=!composerMissingMedia;onRollback();try{renderMediaEditor();}catch{}try{renderPreview();}catch{}try{workspaceUI?.captureChanged();}catch{}}notify(error.message||'Dieses Bild konnte nicht geladen werden. Wähle eine andere Datei.');}return false;}
  finally{if(active()){mediaLoading=false;updateSaveAvailability();$('#media-file').value='';}}
}
function openVideoTail(mode='tail'){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
 if(saving||mediaLoading||savedAltEdit||!$('#composer').open||composerImages.length!==1||!['video/webm','video/mp4'].includes(composerMedia?.type)||document.querySelector('dialog[open]:not(#composer)'))return;
 if(mode==='start'&&composerMedia.type!=='video/mp4')return;
 const target={session:composerGeneration,ticket:composerImages.ticket('replace'),identity:JSON.stringify(composerMedia),checkpoint:composerImages.checkpoint(),cover:composerCover,missing:composerMissingMedia};
 videoTailTarget=target;
 for(const video of $$('#composer video'))video.pause();
 const current=()=>videoTailTarget===target&&target.session===composerGeneration&&$('#composer').open&&composerImages.current(target.ticket)&&JSON.stringify(composerImages.selected)===target.identity;
 void (mode==='start'?videoTailEditor.openStart(composerMedia,{isCurrent:current}):videoTailEditor.open(composerMedia,{isCurrent:current}));
}
function applyVideoTail(media){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
 const target=videoTailTarget;
 if(!target||saving||target.session!==composerGeneration||!$('#composer').open||!composerImages.current(target.ticket)||JSON.stringify(composerImages.selected)!==target.identity)throw Error('Der ursprüngliche Videostand wurde geändert. Bitte erneut öffnen.');
 let committed=false;
 try{composerMedia=composerImages.commit(target.ticket,media);committed=true;composerCover=null;composerMissingMedia=false;$('#workspace-missing-media').hidden=true;renderMediaEditor();renderPreview();}
 catch(error){if(committed&&composerImages.rollback(target.checkpoint)){composerMedia=composerImages.selected;composerCover=target.cover;composerMissingMedia=target.missing;$('#workspace-missing-media').hidden=!target.missing;try{renderMediaEditor();renderPreview();}catch{}}throw error;}
 videoTailTarget=null;
}
async function readVideo(file){if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia)return false;
 if(!file||saving||mediaLoading||savedAltEdit||!$('#composer').open)return false;
 if(composerImages.length){notify('Entferne zuerst die vorhandenen Medien. Ein Beitrag enthält ein Video oder Bilder.');return false;}
 const session=composerGeneration,generation=++mediaGeneration,ticket=composerImages.ticket('add');
 const checkpoint=composerImages.checkpoint(),previousCover=composerCover,previousMissing=composerMissingMedia;let committed=false;
 const controller=new AbortController();videoSelectionController?.abort();videoSelectionController=controller;
 const current=()=>!controller.signal.aborted&&session===composerGeneration&&generation===mediaGeneration&&$('#composer').open&&composerImages.current(ticket);
 mediaLoading=true;updateSaveAvailability();updateDraftSplitAvailability();
 try{const item=await prepareComposerVideo(file,{current,signal:controller.signal});if(!item||!current())return false;
 await prepareMediaCommit(ticket);if(!current())return false;
 composerMedia=composerImages.commit(ticket,item);committed=true;composerCover=null;composerMissingMedia=false;$('#workspace-missing-media').hidden=true;
 renderMediaEditor();renderPreview();$('#media-alt').focus();return true;
 }catch(error){if(session===composerGeneration&&generation===mediaGeneration&&$('#composer').open){if(committed&&composerImages.rollback(checkpoint)){composerMedia=composerImages.selected;composerCover=previousCover;composerMissingMedia=previousMissing;$('#workspace-missing-media').hidden=!previousMissing;try{renderMediaEditor();renderPreview();}catch{}}notify(error.message||'Video konnte nicht geladen werden.');}return false;}
 finally{if(videoSelectionController===controller)videoSelectionController=null;if(session===composerGeneration&&generation===mediaGeneration){mediaLoading=false;updateSaveAvailability();updateDraftSplitAvailability();}$('#video-file').value='';}
}
function renderSlotButton({target,candidate}){
  const time=candidate.local.slice(11);
  return `<button type="button" class="calendar-slot" data-slot-instant="${esc(candidate.instant)}" data-slot-channel="${esc(target.id)}" aria-label="Freier Posting-Termin für ${esc(target.name)} um ${esc(time)} Uhr">${platform(target.id,'tiny')}<span>${esc(time)} · Frei</span></button>`;
}

function openCalendarAppointment(button){
  if(view!=='calendar'||calendarRescheduleBusy()||!$('#content').contains(button))return;
  try{
    if(button.dataset.slotInstant){
      const target=button.dataset.slotChannel;
      if(channel!=='all'&&channel!==target)return;
      const appointment=selectCalendarSlot(state,visiblePeriod(),{channel:target,instant:button.dataset.slotInstant});
      openComposer(null,appointment.local.slice(0,10),false,{channels:[target],timeZone:currentZone(),appointment});
      return;
    }
    const hour=button.dataset.calendarHour;
    if(range!=='day'||!/^(?:[01]\d|2[0-3]):00$/.test(hour))return;
    const day=dateKey(anchor),local=day+'T'+hour;
    if(zonedInstant(local,currentZone())<=new Date())throw Error('Wähle einen Zeitpunkt in der Zukunft.');
    openComposer(null,day,false,{channels:[channel==='all'?'instagram':channel],timeZone:currentZone(),appointment:{local}});
  }catch(error){notify(error.message);}
}

// A day drill-down does not replace the user's preferred calendar range.
function openPlannerDay(button){
  if(!['home','calendar','list'].includes(view)||!$('#content').contains(button)||document.querySelector('dialog[open]'))return;
  const day=queueCalendarDay(button.dataset.openDay);
  if(!day)return;
  anchor=day;
  range='day';
  if(view==='home'){
    channel='all';query='';postTag='';calendarStatus='all';$('#search').value='';
  }
  if(view==='calendar')render();
  else goView('calendar');
  $('#period-title').focus();
}

function stepCalendar(direction){
  if(range==='month')anchor=new Date(anchor.getFullYear(),anchor.getMonth()+direction,1);
  else anchor=addDays(anchor,direction*(range==='week'?7:1));
  render();
}

function dismissFilterMenu(){
  const filters=$('#planning-filters');
  const focus=filters.open?filters.querySelector('summary'):$('#search');
  filters.open=false;
  focus.focus();
}

function goView(next,queueDay=null){ideaReuseNavigation++;const fromMore=$('#more-dialog').open;if(fromMore)$('#more-dialog').close();queueCalendarReturnDay=queueDay;const changed=view!==next;view=next;render();if(changed||fromMore)$('#page-title').focus();}

function deliveryStatus() {
  const planned=state.posts.some(post=>post.id===editingId&&post.status==='scheduled');
  return planned?'scheduled':composerTiming.deliveryStatus;
}

function updateDeliveryAction(selected) {
  const button=$('#review-delivery');
  const scheduled=deliveryStatus()==='scheduled';
  const label=scheduled?'Planen & prüfen':'Zum Versand';
  const caption=$('#review-delivery-label');
  if(caption.textContent!==label)caption.textContent=label;
  button.hidden=!plannerLoaded||!selected.length;
  button.disabled=saving||mediaLoading||!!savedAltEdit;
  const direct=composerAccounts?.captureReview(selected);
  button.title=direct?(selected.length===1?'Speichern und Vorschau öffnen':
    scheduled?'Termin speichern und gemeinsam prüfen':'Entwurf speichern und Sofortversand prüfen'):
    scheduled&&batchAccountOffer(selected)?'Termin speichern und fehlende Konten anzeigen':
    scheduled?'Termin speichern und Versand prüfen':'Als Entwurf speichern und Versand prüfen';
  button.setAttribute('aria-label',label+' · '+button.title);
  if(!saving){
    const login=$('#composer-login');
    const anchor=$(selected.length>1?'#variant-tabs':'#composer-channels');
    if(login.previousElementSibling!==anchor)anchor.after(login);
    composerLogin.update(loginOffer(selected),scheduled);
  }
}

function batchAccountOffer(ids) {
  if(ids.length<2||ids.length>5||!plannerLoaded||store.mutationRequiresReload||window.opener||composerCover||
      !ids.every(id=>loginSupportsMedia(id,composerChannelMedia?.[id]??composerImages.items)))return null;
  return composerAccounts?.captureBatchConnections(ids);
}

function loginOffer(selected) {
  // A change in the set of channels requires a fresh choice of tab.
  if(loginTab&&(loginTab.generation!==composerGeneration||loginTab.target!==activeTextTarget||
      !sameLoginSelection(loginTab.selected,selected)))loginTab=null;
  if(!selected.length||!plannerLoaded||store.mutationRequiresReload||window.opener||composerCover)return null;
  const target=selected.length===1?selected[0]:loginTab?.target;
  if(!target||!selected.includes(target))return null;
  const items=composerChannelMedia?.[target]??composerImages.items;
  if(target==='x'){
    if(selected.length!==1)return null;
    if(!composerAccounts||items.length||deliveryStatus()!=='draft'||!window.navigator.userActivation||
       !$('#composer-channels input[value=x]:checked:enabled'))return null;
    const text=effectiveText(editorPost(),'x');
    if(!canPrefillX(text))return null;
    return Object.freeze({provider:'x',route:'intent',matchesText:value=>value===text,
      current:()=>state.channels.some(c=>c.id==='x'&&c.enabled!==false&&(c.platform??c.id)==='x')});
  }
  const ticket=target==='mastodon'?composerAccounts?.captureMastodonSetup(selected,target):composerAccounts?.captureLogin(selected,target);
  return ticket&&loginSupportsMedia(ticket.provider,items)?ticket:null;
}

function sameLoginSelection(a,b) {
  return a===b||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((id,index)=>id===b[index]);
}

async function connectFromComposer(ticket,scheduled) {
  if(saving||mediaLoading||savedAltEdit||deliveryBlocked()||document.hidden)return;
  const status=deliveryStatus();
  const offer=loginOffer(editorPost().channels);
  const matches=offer?.provider===ticket.provider&&sameLoginSelection(offer.selection,ticket.selection)&&(
    ticket.provider==='x'?offer.route===ticket.route&&ticket.matchesText(effectiveText(editorPost(),'x')):
    ticket.provider==='mastodon'?offer.route===ticket.route:sameComposerRoute(offer.route,ticket.route));
  if(!matches||!ticket.current()||scheduled!==(status==='scheduled')){
    updateDeliveryAction(editorPost().channels);
    return notify('Prüfe Konto und Termin erneut.');
  }
  const action=createComposerConnection(ticket);
  if(!action)return;
  try{return await saveForReview(status,action);}
  finally{action.cancel();}
}

function deliveryBlocked() {
  return !plannerLoaded||!$('#composer').open||workspacePlannerReading||workspaceRestoring||
    splitPending||splitNeedsReload||imageStudio.hasPendingWork||store.mutationRequiresReload||
    !!document.querySelector('dialog[open]:not(#composer)')||!$('#composer-channels input:checked');
}

// Persist through the usual revision-checked save. A planned post must keep its
// appointment and the "continue writing" preference must not take over this path.
async function reviewDelivery() {
  if(saving||mediaLoading||savedAltEdit)return;
  if(deliveryBlocked())return notify('Prüfe die Arbeitsfassung und die Kanalauswahl.');
  const status=deliveryStatus();
  const ids=editorPost().channels;
  const ticket=composerAccounts?.captureReview(ids);
  const accounts=!ticket&&status==='scheduled'&&batchAccountOffer(ids);
  const review=ticket&&ids.length>1&&status==='draft'?createComposerImmediateReview(ticket):
    ticket?createComposerReview(ticket):accounts?createComposerAccountReview(accounts):null;
  try{return await saveForReview(status,review);}
  finally{review?.cancel();}
}

async function saveForReview(status,review,variantMedia=null) {
  if(workspaceUI?.controller.snapshot.phase==='saving'){
    const generation=composerGeneration,editor=editorSnapshot();
    saving=true;
    setComposerBusy(true);
    let confirmed;
    try {confirmed=await workspaceUI.waitForAutosave();}
    finally {saving=false;setComposerBusy(false);}
    if(generation!==composerGeneration||deliveryBlocked()||editor!==editorSnapshot())return;
    if(!confirmed)return notify('Prüfe zuerst die Sicherung der Arbeitsfassung.');
  }
  if(workspaceUI?.controller.snapshot.pendingWrite)return notify('Prüfe zuerst die Sicherung der Arbeitsfassung.');
  if(status!==deliveryStatus())return notify('Prüfe den Termin erneut.');
  if(variantMedia&&(!variantMedia.current()||variantMedia.target!==activeTextTarget))return;
  return savePost(status,{delivery:true,review,variantMedia});
}

function queueStatusForPost(id) {
  const post=state.posts.find(item=>item.id===id);
  return post?planningStatus(post,{needsReview:scheduleNeedsReview(post)}).kind:'planned';
}

function focusDelivery(id,channelId=null) {
  queueMode='plan';
  queueStatus=queueStatusForPost(id);
  channel='all';
  query=postTag=$('#search').value='';
  goView('queue');
  const group=$$('[data-queue-delivery-post]').find(node=>node.dataset.queueDeliveryPost===id);
  if(group)group.dataset.reviewing='';
  const action=channelId
    ?[...group?.querySelectorAll('.queue-delivery-action')??[]].find(node=>node.dataset.queueDeliveryChannel===channelId)
    :group?.querySelector('.queue-delivery-action');
  const target=action??$$('#content [data-post-id]').find(node=>node.dataset.postId===id);
  target?.focus({preventScroll:true});
  target?.scrollIntoView({block:'center',behavior:'instant'});
}

function openSavedDelivery(id,review) {
  focusDelivery(id);
  notify(queueStatus==='review'?'Bitte prüfe zuerst den Termin.':
    queueStatus==='draft'?'Entwurf gespeichert.':'Termin gespeichert.');
  if(!review||queueStatus==='review'||!deliveryCheck)return;
  const plan=state,history=deliveryCheck,generation=journalRequest;
  return review.open({
    state:plan,postId:id,history,getStoredMediaSize:store.getStoredMediaSize,
    current:snapshot=>view==='queue'&&queueMode==='plan'&&channel==='all'&&!saving&&!renewingQueue&&
      config.enableHostedProviderCallbacks===true&&plannerLoaded&&plan===state&&history===deliveryCheck&&
      generation===journalRequest&&(!snapshot||snapshot===journal)&&!store.mutationRequiresReload&&
      !document.querySelector('dialog[open]'),
    openSingle:(href,provider)=>{
      if(provider==='youtube')void openYoutubePlanner(href);
      else location.assign(href);
    },
    onChanged:()=>notify('Der Plan wurde inzwischen geändert. Lade die Seite neu.'),
    onPlanUnavailable:()=>notify('Gespeichert. Plan konnte nicht geprüft werden. Lade die Seite neu.'),
    onLoginBlocked:()=>notify('Gespeichert. Prüfe Konto und Format in der Queue.'),
    onXExpired:()=>notify('Gespeichert. Wähle „Text in X öffnen“ in der Queue.'),
    openAccounts:()=>{
      connectBatchPost(id,String(plan.revision));
      return $('#batch-connections').open;
    },
    openImmediate:count=>reviewBatchPost(id,String(plan.revision),count,'immediate'),
    openBatch:count=>reviewBatchPost(id,String(plan.revision),count)
  });
}

function openHomeTask(task) {
  if(view!=='home'||!plannerLoaded||saving||workspacePlannerReading||document.querySelector('dialog[open]'))return;
  if(task.kind==='reuse'){
    if(store.mutationRequiresReload||localFallback)return notify('Bitte lade die Planung neu.');
    openComposer(null,null,true,task.draft);
    return;
  }
  if(task.kind==='account'){
    goView('connections');
    connectionsPanel.focusAccount(task.accountId);
    return;
  }
  // The full queue must recheck all receipts, even after a prior visit.
  journalRequest++;
  journal={phase:'idle'};
  if(task.kind==='journal'){
    channel='all';
    query=postTag=$('#search').value='';
    journalFilter='all';
    queueMode='journal';
    goView('queue');
  }else if(state.posts.some(post=>post.id===task.postId&&post.channels.includes(task.channelId))){
    focusDelivery(task.postId,task.channelId);
  }
}

function currentQueueDeliveryRenderer() {
  const hosted=config.enableHostedProviderCallbacks===true;
  const single=queueDeliveryRenderer(state,{channel,hosted,
    journal:journal.plannerState===state?journal:undefined,getStoredMediaSize:store.getStoredMediaSize});
  if(!hosted||!journal.batchLoaded||channel!=='all'||journal.plannerState!==state)return single;
  const options={getStoredMediaSize:store.getStoredMediaSize};
  const candidates=createBatchCandidateReader(state,journal,options);
  const accounts=createBatchConnectionsReader(state,journal,options);
  const immediate=createImmediateReader(state,journal,options);
  return post=>{
    const buttons=single(post);
    if(!buttons||post.channels.length<2)return buttons;
    if(post.status==='draft'&&!store.mutationRequiresReload)return immediateShortcut(immediate(post.id))+buttons;
    if(post.status!=='scheduled')return buttons;
    const ready=candidates(post.id);
    const connect=ready.length===post.channels.length||window.opener||store.mutationRequiresReload
      ?'':batchConnectionsButton(accounts(post.id));
    return connect+batchShortcut(ready)+buttons;
  };
}

function batchQueueCurrent(plan,snapshot,revision) {
  return view==='queue'&&queueMode==='plan'&&channel==='all'&&!saving&&!renewingQueue&&
    config.enableHostedProviderCallbacks===true&&plannerLoaded&&plan===state&&snapshot===journal&&
    snapshot.batchLoaded&&revision===String(plan.revision)&&!store.mutationRequiresReload;
}

function connectBatchPost(postId,revision,returning=null){
  const plan=state,original=journal,dialog=$('#batch-connections');
  const current=()=>batchQueueCurrent(plan,original,revision)&&!window.opener&&!document.hidden&&
    !document.querySelector('dialog[open]:not(#batch-connections)');
  if(!current()||dialog.open)return;
  const getRows=()=>batchConnections(plan,original,postId,{getStoredMediaSize:store.getStoredMediaSize});
  const rows=getRows();
  const target=returning&&rows.find(row=>row.channelId===returning.channelId&&row.provider===returning.provider);
  if(!rows.length||returning&&!target){
    renderQueueDeliveryChange();
    return notify('Prüfe Termin, Konten und Versandverlauf.');
  }
  const group=$$('[data-queue-delivery-post]').find(node=>node.dataset.queueDeliveryPost===postId);
  if(!group)return;
  const focus=()=>group.querySelector('[data-queue-accounts],[data-queue-batch],.queue-delivery-action')?.focus({preventScroll:true});
  if(returning){
    focus();
    group.scrollIntoView({block:'center',behavior:'instant'});
  }
  if(rows.every(row=>row.route==='linked')){
    // A successful login can open the joint preview only for the complete
    // original appointment. A cancellation must never lead to a preview.
    if(returning?.outcome==='linked')return reviewBatchPost(postId,revision,rows.length);
    return notify('Konten aktualisiert. Prüfe den Termin in der Queue.');
  }
  const key=JSON.stringify(rows);
  const valid=()=>current()&&JSON.stringify(getRows())===key;
  openBatchConnections(dialog,rows,{
    returning:target&&target.route!=='linked'&&returning.outcome==='linked'?{...returning,outcome:'failed'}:returning,
    current:valid,
    onLogin:(row,{signal})=>startBatchConnection(row,{
      signal,current:item=>dialog.open&&item.route!=='linked'&&rows.includes(item)&&valid()
    }),
    onClose:()=>{if(current())focus();}
  });
}

function reviewBatch(button){
  if(!button.isConnected)return;
  const {queueBatch:postId,revision}=button.dataset;
  reviewBatchPost(postId,revision);
}

function reviewBatchPost(postId,revision,expectedCount=null,mode='schedule'){
  const plan=state,original=journal;
  const immediate=mode==='immediate';
  const read=immediate?immediateCandidates:batchCandidates;
  const current=()=>batchQueueCurrent(plan,original,revision);
  if(!current()||document.querySelector('dialog[open]'))return;
  const candidates=()=>read(plan,original,postId,{getStoredMediaSize:store.getStoredMediaSize});
  const items=candidates();
  if(expectedCount!==null&&items.length!==expectedCount)return;
  if(items.length<2){
    renderQueueDeliveryChange();
    return notify(immediate?'Prüfe den Entwurf und die einzelnen Kanäle.':'Prüfe den Termin und die einzelnen Kanäle.');
  }
  const key=JSON.stringify(items);
  const show=immediate?openBatchImmediate:openBatchSchedule;
  show($('#batch-schedule'),items,{
    current:()=>current()&&JSON.stringify(candidates())===key,
    onClose:changed=>{
      if(changed)void refreshJournal({keepKnown:true});
      if(view==='queue'&&queueMode==='plan'){
        const group=$$('[data-queue-delivery-post]').find(node=>node.dataset.queueDeliveryPost===postId);
        const focus=group?.querySelector(changed?'.queue-delivery-action':immediate?'[data-queue-now]':'[data-queue-batch]')??group?.querySelector('.queue-delivery-action');
        focus?.focus({preventScroll:true});
      }
    }
  });
}

function renderQueueDeliveryChange() {
  if(journal.phase!=='ready'||journal.plannerState!==state)return;
  const active=document.activeElement;
  // An arriving board or community can change the matching rows and counters.
  if(query.trim()){
    render();
    if(active?.id==='queue-status')$('#queue-status')?.focus();
    return;
  }
  const posts=new Map(state.posts.map(post=>[post.id,post]));
  const renderDelivery=currentQueueDeliveryRenderer();
  for(const group of $$('[data-queue-delivery-post]')){
    const post=posts.get(group.dataset.queueDeliveryPost);
    if(!post)continue;
    const html=renderDelivery(post);
    if(group.innerHTML===html)continue;
    const focusChannel=group.contains(active)?active.dataset.queueDeliveryChannel:null;
    const batch=group.contains(active)&&(active.dataset.queueBatch||active.dataset.queueAccounts||active.dataset.queueNow);
    const accounts=group.contains(active)&&active.dataset.queueAccounts;
    const manual=focusChannel&&active.hasAttribute('data-queue-manual');
    group.innerHTML=html;
    if(batch)(group.querySelector(accounts?'[data-queue-accounts]':active.dataset.queueNow?'[data-queue-now]':'[data-queue-batch]')??
      group.querySelector('[data-queue-accounts],[data-queue-batch],[data-queue-now],.queue-delivery-action'))?.focus({preventScroll:true});
    if(focusChannel){
      const choices=[...group.querySelectorAll('[data-queue-delivery-channel]')].filter(item=>item.dataset.queueDeliveryChannel===focusChannel);
      (choices.find(item=>item.hasAttribute('data-queue-manual')===manual)??choices[0])?.focus();
    }
  }
}

function renderJournalChange() {
  if (view!=='queue') return;
  if (queueMode!=='journal') {
    renderQueueDeliveryChange();
    return;
  }
  const active=document.activeElement;
  const {queueMode:mode,journalFilter:filter}=active?.dataset??{};
  render();
  if (active?.id==='journal-filter') $('#journal-filter')?.focus();
  else if (active?.hasAttribute('data-journal-refresh')) $('[data-journal-refresh]')?.focus();
  else if (mode==='journal') $('[data-queue-mode="journal"]')?.focus();
  else if (Object.hasOwn(JOURNAL_FILTERS,filter)) $(`[data-journal-filter="${filter}"]`)?.focus();
}

let accountChecks;
async function loadQueueRoutes(snapshot) {
  accountChecks?.abort();
  const controller=accountChecks=new AbortController();
  const ref=returningToQueue;
  const current=()=>!controller.signal.aborted && snapshot===journal && snapshot.plannerState===state;
  const issues={};
  const read=ids=>readQueueLogins(ids,{siteOrigin:location.origin,signal:controller.signal,
    onIssue:(id,issue)=>{if(ids.includes(id))issues[id]=issue;}});
  // Threads, TikTok, Pinterest and Reddit share one response. Keep its other
  // routes so a cancelled return never has to request that endpoint again.
  const providers=ref?(socialIds.includes(ref.provider)?socialIds:[ref.provider]):queueLoginProviders(snapshot.plannerState,snapshot);
  if (!providers.length) {
    snapshot.batchLoaded=true;
    if(view==='queue'&&queueMode==='plan'&&!renewingQueue)renderQueueDeliveryChange();
    return;
  }
  const routes=await read(providers);
  if(!current()) return;
  snapshot.loginRoutes=routes;
  snapshot.accountIssues={...issues};
  if(ref && returningToQueue===ref){
    returningToQueue=null;
    if(view==='queue' && queueMode==='plan' && !document.hidden && !saving && !document.querySelector('dialog[open]')){
      const href=!store.mutationRequiresReload && queuedLoginReview(state,snapshot,ref,store.getStoredMediaSize);
      if(!href) notify(ref.revision===state.revision?'Prüfe Konto und Versandverlauf.':'Beitrag oder Plan geändert. Öffne den Beitrag erneut.');
      else if(ref.provider!=='youtube') return location.replace(href);
      else {
        await openYoutubePlanner(href);
        // Closing the upload dialog already refreshes the complete journal.
        if(!current() || document.querySelector('dialog.youtube-upload-dialog[open]')) return;
      }
    }
  }
  const show=complete=>{
    snapshot.batchLoaded=complete;
    if(!renewingQueue && view==='queue' && queueMode==='plan') renderQueueDeliveryChange();
  };
  if(!current())return;
  // The user stayed in the queue. Complete the other checks only now.
  const remaining=ref?queueLoginProviders(snapshot.plannerState,snapshot).filter(id=>!providers.includes(id)):[];
  show(!remaining.length);
  if(!remaining.length) return;
  const more=await read(remaining);
  if(!current()) return;
  snapshot.loginRoutes={...routes,...more};
  snapshot.accountIssues=issues;
  show(true);
}

async function refreshJournal({keepKnown=false}={}) {
  const generation=++journalRequest;
  const plannerState=state;
  const prior=keepKnown&&journal.plannerState===plannerState?journal:{};
  journal={...prior,phase:'loading',plannerState,errors:[]};
  renderJournalChange();
  const snapshot=await readJournalSnapshot(plannerState);
  if (generation!==journalRequest) return;
  journal=snapshot;
  renderJournalChange();
  if (config.enableHostedProviderCallbacks===true) await loadQueueRoutes(journal);
  return generation===journalRequest&&snapshot===journal?snapshot:null;
}

// Home asks only for the histories used by active posts. Keep that partial
// snapshot separate from the complete Queue, including its delivery controls.
async function readJournalSnapshot(plannerState,providers=null) {
  const hosted=config.enableHostedProviderCallbacks===true;
  const needs=id=>hosted&&(!providers||providers.includes(id));
  const meta=needs('facebook')||needs('instagram');
  const social=hosted&&(!providers||socialProviders.some(needs));
  const [manualResult,metaResult,scheduleResult,blueskyResult,socialResult,youtubeResult,mastodonResult]=await Promise.allSettled([
    manualPublications.list(),meta?loadMetaHistory():null,meta?loadMetaSchedule():null,
    needs('bluesky')?loadBlueskyHistory():null,social?loadSocialHistory():null,needs('youtube')?loadYouTubeHistory():null,
    needs('mastodon')?loadMastodonHistory(plannerState.revision):null
  ]);
  const snapshot={phase:'ready',plannerState,manual:manualResult.value??[],meta:metaResult.value?.receipts??[],
    bluesky:blueskyResult.value?.receipts??[],schedule:scheduleResult.value??null,
    youtube:youtubeResult.value?.receipts??[],mastodon:mastodonResult.value?.receipts??[],
    social:socialResult.value?.receipts??[],readyProviders:socialResult.value?.readyProviders??[],
    renewableProviders:socialResult.value?.renewableProviders??[],
    historyPartial:[metaResult,blueskyResult,socialResult,youtubeResult,mastodonResult].some(result=>result.value?.hasMore===true),
    historyCoverage:{
      manual:manualResult.status==='fulfilled',
      meta:metaResult.status==='fulfilled'&&!metaResult.value?.hasMore,
      bluesky:blueskyResult.status==='fulfilled'&&!blueskyResult.value?.hasMore,
      social:socialResult.status==='fulfilled'&&!socialResult.value?.hasMore,
      mastodon:mastodonResult.status==='fulfilled'&&(!mastodonResult.value?.hasMore||mastodonResult.value.activeComplete===true),
      youtube:youtubeResult.status==='fulfilled'&&!youtubeResult.value?.hasMore,
      schedule:scheduleResult.status==='fulfilled'&&!scheduleResult.value?.hasMore
    },errors:[]};
  if (manualResult.status==='rejected') snapshot.errors.push('Manuelle Veröffentlichungen');
  if (metaResult.status==='rejected') snapshot.errors.push('Meta-Verlauf');
  if (scheduleResult.status==='rejected') snapshot.errors.push('Geplanter Meta-Versand');
  if (blueskyResult.status==='rejected') snapshot.errors.push('Bluesky-Verlauf');
  if (mastodonResult.status==='rejected') snapshot.errors.push('Mastodon-Verlauf');
  if (youtubeResult.status==='rejected') snapshot.errors.push('YouTube-Uploads');
  if (socialResult.status==='rejected') snapshot.errors.push('Verlauf für LinkedIn, Threads, Pinterest, Reddit und TikTok');
  return snapshot;
}

let renewingQueue=false;
async function renewQueueAccount(button) {
  if (renewingQueue || saving || document.hidden || config.enableHostedProviderCallbacks!==true || journal.phase!=='ready' ||
      journal.plannerState!==state || document.querySelector('dialog[open]')) return;
  const connect=!!button.dataset.queueConnect;
  const select=connect?queuedLogin:queuedRenewal;
  const selection=select(state,journal,button,store.getStoredMediaSize);
  if (!selection) return;
  const {href}=selection;
  const original=journal;
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  let left=false,opening=false;
  const visibility=()=>{if(document.hidden)left=true;};
  const current=()=>!left && !document.hidden && !controller.signal.aborted && view==='queue' && queueMode==='plan' &&
    button.isConnected && !saving && journal===original && state===original.plannerState && !document.querySelector('dialog[open]');
  renewingQueue=true;
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  const label=button.querySelector('small');
  const previous=label.textContent;
  label.textContent=connect?'Anmeldung startet …':'Wird erneuert …';
  window.addEventListener('pagehide',cancel,{once:true});
  document.addEventListener('visibilitychange',visibility);
  try {
    if(connect){
      if(store.mutationRequiresReload) return notify('Bitte lade die Queue neu.');
      const {provider,route}=selection;
      const authorization=await startQueueLogin(selection,{signal:controller.signal,siteOrigin:location.origin});
      if(!current() || store.mutationRequiresReload) return;
      const rechecked=queuedLogin(state,journal,button,store.getStoredMediaSize);
      if(rechecked?.provider!==provider || rechecked.route!==route || rechecked.href!==href) return;
      rememberQueueLogin(window,{provider,route,postId:button.dataset.queueConnect,
        channelId:button.dataset.queueDeliveryChannel,revision:state.revision});
      window.top.location.href=authorization;
      opening=true;
      return;
    }
    const {provider,connectionId,revision}=selection.grant;
    const {publisher}=await renewSocialPublisher(provider,{connectionId,revision},{signal:controller.signal});
    if (current() && publisher && href.startsWith(publisher+'#') &&
        queuedRenewal(state,journal,button,store.getStoredMediaSize)?.href===href) {
      location.assign(href);
      opening=true;
      return;
    }
    if (current()) notify('Zugriff nicht bestätigt. Prüfe das Konto unter Verbindungen.');
  } catch {
    if (connect) forgetQueueLogin(window);
    if (current()) notify(connect?'Anmeldung nicht gestartet. Prüfe das Konto unter Verbindungen.':'Kontostatus unklar. Prüfe das Konto unter Verbindungen.');
  } finally {
    window.removeEventListener('pagehide',cancel);
    document.removeEventListener('visibilitychange',visibility);
    renewingQueue=false;
    button.disabled=false;
    button.removeAttribute('aria-busy');
    label.textContent=previous;
    if (!opening && !controller.signal.aborted && original===journal && view==='queue') void refreshJournal({keepKnown:true});
  }
}

function openEditorialHandoff(postId,initialChannelId) {
  if (!plannerLoaded||saving||document.querySelector('dialog[open]')) return;
  const hosted=config.enableHostedProviderCallbacks===true;
  const snapshot=state;
  const known=hosted&&journal.plannerState===state&&journal.phase==='ready';
  const checked=known&&!!journal.accountIssues;
  const options={metaEnabled:checked,blueskyEnabled:checked,mastodonEnabled:known&&canHandoffMastodon(snapshot,journal,postId),youtubeEnabled:checked,
    accountIssues:known?journal.accountIssues:undefined,
    readyProviders:known?journal.readyProviders:[],social:known?journal.social:[],mastodon:known?journal.mastodon:[],getStoredMediaSize:store.getStoredMediaSize};
  const choices=editorialHandoff(snapshot,postId,options);
  if (!choices.length) return;
  const revision=store.plannerRevision??state.revision;
  let changed=false;
  const controller=new AbortController();
  showInfo('Übergabe','');
  $('#info-dialog').addEventListener('close',()=>{
    controller.abort();
    if (!changed||journal.phase==='idle') return;
    if (view==='queue'&&queueMode==='journal') $('[data-queue-mode="journal"]')?.focus();
    void refreshJournal({keepKnown:true});
  },{once:true});
  const updateNative=mountEditorialHandoff($('#info-content'),choices,{
    initialChannelId,manualClient:manualPublications,timeZone:currentZone(),
    manualReference:Number.isSafeInteger(revision)?{postId,revision}:null,
    onManualChanged:()=>{changed=true;}
  });
  // The content library can open a handoff without visiting the queue first.
  // Keep the manual tools usable while the server checks the connected accounts.
  if(hosted&&!checked){
    const ids=choices.map(choice=>choice.provider);
    const live=()=>!controller.signal.aborted&&state===snapshot&&$('#info-dialog').open;
    const sync=()=>{if(live())updateNative(editorialHandoff(snapshot,postId,options));};
    const providers=ids.filter(id=>id==='mastodon'||socialProviders.includes(id));
    if(!known&&providers.length)void readJournalSnapshot(snapshot,providers).then(history=>{
      Object.assign(options,{mastodonEnabled:providers.includes('mastodon')&&canHandoffMastodon(snapshot,history,postId),
        readyProviders:history.readyProviders,social:history.social,mastodon:history.mastodon});
      sync();
    }).catch(()=>{});
    const targets=ids.filter(id=>['facebook','instagram','bluesky','youtube'].includes(id));
    if(targets.length){
      const accountIssues={};
      void readQueueLogins(targets,{siteOrigin:location.origin,signal:controller.signal,
        onIssue:(id,issue)=>{accountIssues[id]=issue;}}).then(()=>{
        Object.assign(options,{accountIssues,metaEnabled:true,blueskyEnabled:true,youtubeEnabled:true});
        sync();
      }).catch(()=>{});
    }
  }
  $('#handoff-channel').focus();
}

let loadingYoutubeVideo=null;
function youtubeReceiptId(hash){
  return /^#youtube-upload=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
}
async function openYoutubeReceipt(id){
  if(!id||!plannerLoaded||saving||loadingYoutubeVideo||config.enableHostedProviderCallbacks!==true||
     document.querySelector('dialog[open]')||view!=='queue')return;
  const controller=loadingYoutubeVideo=new AbortController();
  const cancel=()=>controller.abort();
  window.addEventListener('pagehide',cancel,{once:true});
  window.addEventListener('hashchange',cancel,{once:true});
  try{
    const readiness=await createYouTubeConnectionClient().load({signal:controller.signal});
    if(controller.signal.aborted||document.hidden||view!=='queue'||saving||document.querySelector('dialog[open]'))return;
    if(!await connectionsPanel.showYoutubeReceipt(readiness,id)&&!document.querySelector('dialog[open]'))throw Error();
  }catch{
    if(view==='queue'&&!controller.signal.aborted)notify('YouTube-Upload nicht verfügbar.');
  }finally{
    window.removeEventListener('pagehide',cancel);
    window.removeEventListener('hashchange',cancel);
    if(loadingYoutubeVideo===controller)loadingYoutubeVideo=null;
  }
}
// A completed upload may already be durable even if the last response was lost.
// Reload the ledger after closing, without repeating any upload request.
document.addEventListener('close',event=>{
  if(view==='queue'&&event.target.matches?.('dialog.youtube-upload-dialog')&&!event.target.open&&
     plannerLoaded&&config.enableHostedProviderCallbacks===true)void refreshJournal({keepKnown:true});
},true);
async function openYoutubePlanner(hash) {
  const info=$('#info-dialog');
  if (!plannerLoaded || saving || loadingYoutubeVideo || config.enableHostedProviderCallbacks!==true ||
      document.querySelector('dialog[open]:not(#info-dialog)')) return;
  const ref=youtubePlannerReference(hash);
  const snapshot=state;
  const controller=new AbortController();
  loadingYoutubeVideo=controller;
  const cancel=()=>controller.abort();
  const cleanup=()=>{
    clearTimeout(timer);
    info.removeEventListener('close',cancel);
    window.removeEventListener('pagehide',cancel);
    window.removeEventListener('hashchange',cancel);
    if (loadingYoutubeVideo===controller) loadingYoutubeVideo=null;
  };
  const timer=setTimeout(()=>controller.abort('timeout'),30000);
  showInfo('YouTube','<p role="status">Video wird geladen …</p>');
  info.addEventListener('close',cancel,{once:true});
  window.addEventListener('pagehide',cancel,{once:true});
  window.addEventListener('hashchange',cancel,{once:true});
  try {
    if (!ref || ref.revision!==snapshot.revision || store.mutationRequiresReload) throw Error();
    const {readiness,draft}=await loadYoutubePlannerVideo(ref,{signal:controller.signal});
    controller.signal.throwIfAborted();
    if (!info.open || state!==snapshot || saving || store.mutationRequiresReload) throw Error();
    cleanup();
    info.close();
    const opened=await connectionsPanel.showPlannerUpload(readiness,draft);
    if (!opened && !document.querySelector('dialog[open]')) notify('Video konnte nicht übernommen werden.');
  } catch (error) {
    if (controller.signal.aborted && controller.signal.reason!=='timeout') return;
    if (error?.message==='YOUTUBE_NOT_READY') {
      showInfo('YouTube verbinden','<p>Prüfe den Kanal und die Upload-Freigabe.</p><a class="button primary" href="#connections" data-youtube-setup>Zu den Konten</a>');
      $('[data-youtube-setup]').addEventListener('click',()=>info.close(),{once:true});
    } else if (info.open) showInfo('Video nicht verfügbar','<p>Lade die Queue neu und prüfe das gespeicherte Video.</p>');
    else notify('Video konnte nicht übernommen werden.');
  } finally { cleanup(); }
}

function activateYoutubePlanner(event) {
  const link=event.target.closest('a[data-youtube-planner],a[href^="#youtube-upload="]');
  if (!link || event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const id=youtubeReceiptId(link.hash);
  if(id&&view==='home')goView('queue');
  if(id)return void openYoutubeReceipt(id);
  void openYoutubePlanner(link.hash);
}
$('#review-delivery').addEventListener('click',reviewDelivery);
// A provider can be connected or revoked in another tab while this editor is open.
document.addEventListener('visibilitychange',()=>{
  if(!composerAccounts||!$('#composer').open)return;
  if(document.hidden){
    composerAccounts.close();
    composerLogin.clear();
    clearMastodonPlanningStatus();
  }else{
    const mastodon=refreshMastodonPlanningStatus($('#composer'),{keepDisclosure:true});
    void composerAccounts.open(mastodon);
  }
});
$('#post-title').addEventListener('input',event=>{
  if (saving || !composerLabelState) return;
  composerLabelState.title=event.target.value;
  renderPreview();
});
$('#post-title').addEventListener('keydown',event=>{
  if (event.key==='Enter' && !event.isComposing) {
    event.preventDefault();
    $('#post-text').focus();
  }
});
$('#content').addEventListener('click',activateYoutubePlanner);
$('#content').addEventListener('click',event=>{
  const remove=event.target.closest('button[data-home-delete]');
  if(remove)return void deleteHomePost(remove.dataset.homeDelete);
  if(view==='home'&&plannerLoaded)homeActions.click(event,state);
});
$('#info-content').addEventListener('click',activateYoutubePlanner);
function startChannelDraft(target){
  if (!target || saving || !plannerLoaded || document.querySelector('dialog[open]')) return;
  if (!state.channels.some(c=>c.id===target && c.enabled!==false)) return notify('Kanal in der Planung nicht verfügbar.');
  openComposer(null,null,true,{channels:[target],timeZone:currentZone()});
}
$('#connections-panel').addEventListener('click',event=>{
  if(event.target.closest('#queue-login-return')){
    const ref=queueReturn?.ref;
    if(!ref||saving||document.querySelector('dialog[open]'))return;
    focusDelivery(ref.postId,ref.channelId);
    return;
  }
  if(view==='connections')startChannelDraft(event.target.closest('button[data-account-plan]')?.dataset.accountPlan);
});

function openYoutubeReference() {
  const id=youtubeReceiptId(location.hash);
  if ((!id&&!location.hash.startsWith('#youtube-planner=')) || location.search ||
      !plannerLoaded || config.enableHostedProviderCallbacks!==true || document.querySelector('dialog[open]')) return;
  const hash=location.hash;
  history.replaceState(history.state,'','#queue');
  if(view!=='queue') goView('queue');
  if(id)return void openYoutubeReceipt(id);
  void openYoutubePlanner(hash);
}

$('#content').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if (!button||view!=='queue'||!plannerLoaded) return;
  const {queueMode:mode,journalFilter:filter,journalHandoff,journalChannel,queuePlanDraft,queueHandoff,queueDeliveryChannel}=button.dataset;
  if (mode==='plan'||mode==='journal') {
    if (queueMode===mode) return;
    queueMode=mode;
    if (mode==='journal'&&(journal.phase!=='loading'||journal.plannerState!==state)) void refreshJournal({keepKnown:true});
    else render();
    $(`[data-queue-mode="${mode}"]`)?.focus();
  } else if (queueMode==='journal') {
    if (Object.hasOwn(JOURNAL_FILTERS,filter)) {
      journalFilter=filter;
      renderJournalChange();
    } else if (Object.hasOwn(button.dataset,'journalRefresh')) {
      if (journal.phase!=='loading') void refreshJournal({keepKnown:true});
    } else if (journalHandoff) openEditorialHandoff(journalHandoff,journalChannel);
  } else if (button.dataset.queueAccounts) {
    if(button.isConnected)connectBatchPost(button.dataset.queueAccounts,button.dataset.revision);
  } else if (button.dataset.queueNow) {
    if(button.isConnected)reviewBatchPost(button.dataset.queueNow,button.dataset.revision,null,'immediate');
  } else if (button.dataset.queueBatch) {
    reviewBatch(button);
  } else if ((button.dataset.queueConnect || button.dataset.queueRenew) && queueDeliveryChannel && !saving) {
    void renewQueueAccount(button);
  } else if (button.dataset.queueAccount && queueDeliveryChannel && !saving && !renewingQueue &&
      config.enableHostedProviderCallbacks===true && !document.querySelector('dialog[open]')) {
    const provider=queuedAccount(state,journal,button);
    if(provider){
      goView('connections');
      connectionsPanel.focusAccount(provider,{channel:true});
    }
  } else if (button.dataset.queueX && queueDeliveryChannel && !saving) {
    if (!openQueuedX(state,button)) openEditorialHandoff(button.dataset.queueX,queueDeliveryChannel);
  } else if (queueHandoff&&queueDeliveryChannel) {
    openEditorialHandoff(queueHandoff,queueDeliveryChannel);
  } else if (queueStatus==='draft'&&queuePlanDraft&&!saving&&!workspacePlannerReading&&!document.querySelector('dialog[open]')&&
    state.posts.some(post=>post.id===queuePlanDraft&&post.status==='draft')) {
    openComposer(queuePlanDraft);
    if ($('#composer').open) $('#edit-composer-schedule').click();
  }
});

$('#content').addEventListener('click',event=>{
  if(!['calendar','list'].includes(view)||!event.target.closest('[data-calendar-journal]'))return;
  journalRequest++;
  journal={phase:'idle'};
  journalFilter='all';
  queueMode='journal';
  goView('queue');
});
// A restored tab should pick up completed reviews without opening a
// generation or refresh job. Carry no credentials into browser storage.
function refreshMorningReviews(){
  if(view==='home'&&homeMorning?.available&&!document.hidden&&!document.querySelector('dialog[open]'))
    void homeMorning.refresh(true);
}
document.addEventListener('visibilitychange',refreshMorningReviews);
window.addEventListener('pageshow',event=>{
  if(event.persisted)refreshMorningReviews();
  if(event.persisted&&['calendar','list'].includes(view)){activityRequest=null;refreshCalendarActivity();}
  if(event.persisted&&view==='home'&&plannerLoaded)void homeActions.refresh();
  if(event.persisted&&view==='queue'&&plannerLoaded){
    forgetQueueLogin(window);
    void refreshJournal({keepKnown:true});
  }
});

function backlogAction(button){
  if(view!=='backlog'||!plannerLoaded||!$('#content').contains(button))return;
  if(button.dataset.backlogHandoff){
    openEditorialHandoff(button.dataset.backlogHandoff);
    return;
  }
  if(button.dataset.backlogPlan){
    if(saving||workspacePlannerReading||document.querySelector('dialog[open]'))return;
    if(!state.posts.some(post=>post.id===button.dataset.backlogPlan&&post.status==='draft'))return;
    openComposer(button.dataset.backlogPlan);
    if($('#composer').open)$('#edit-composer-schedule').click();
    return;
  }
  const stage=button.dataset.backlogStage,layout=button.dataset.backlogLayout;
  if(Object.hasOwn(backlogStages,stage)){
    backlogStage=stage;render();$('[data-backlog-stage="'+stage+'"]').focus();
  }else if(['list','grid'].includes(layout)){
    backlogLayout=layout;render();$('[data-backlog-layout="'+layout+'"]').focus();
  }
}

function galleryState(){
  return {...state,galleryImages:store.galleryImages,galleryVideos:store.galleryVideos};
}
document.addEventListener('takt-gallery-changed',()=>{
  if(view==='media'&&plannerLoaded)render();
});
function planGalleryImage(media){
  openComposer();
  return openSavedImages([media]);
}
function completeGalleryImage(media){
  showInfo('Bild für Beitrag',`<div class="library-large-preview"><img src="${esc(media.url)}" alt="">
    <label>Alternativtext<textarea id="gallery-alt" maxlength="500" rows="3"></textarea></label>
    <p role="status" id="gallery-note"></p>
    <button class="button primary" id="gallery-plan" type="button">Beitrag planen</button></div>`);
  const button=$('#gallery-plan'),field=$('#gallery-alt'),note=$('#gallery-note');
  button.onclick=async()=>{
    if(!field.value.trim()){field.focus();return;}
    button.disabled=field.disabled=true;
    try{
      const updated=await describeImage(media,field.value.trim());
      if(!button.isConnected||!$('#info-dialog').open)return;
      $('#info-dialog').close();
      await planGalleryImage(updated);
    }catch(error){
      if($('#info-dialog').open)note.textContent=error.message;
      else notify(error.message);
    }finally{button.disabled=field.disabled=false;}
  };
  field.focus();
}
async function libraryAction(button){
  if(view!=='media'||!plannerLoaded||!$('#content').contains(button))return;
  if(button.dataset.action==='library-reset'){
    mediaKind='all';mediaQuery='';render();$('#search').focus();
    return;
  }
  if(['all','image','video'].includes(button.dataset.libraryKind)){
    mediaKind=button.dataset.libraryKind;
    render();
    $('#content [data-library-kind="'+mediaKind+'"]').focus();
    return;
  }
  if(saving||workspacePlannerReading||document.querySelector('dialog[open]'))return;
  const items=editorialMedia(galleryState());
  const item=items.find(item=>item.id===(button.dataset.libraryPreview||button.dataset.libraryCopy));
  if(!item)return;
  if(button.dataset.libraryCopy){
    if(!item.canPlan||localFallback||workspaceRestoring||mediaLoading)return;
    if(item.kind==='video'){
      // Reuse the validated, owned reference without uploading another copy.
      // The new post stays unsaved until the normal editor checks pass.
      openComposer(null,null,false,{fromLibrary:true,channels:videoDraftChannels(state,item.media)});
      if(!$('#composer').open||editingId||composerImages.length)return;
      composerMedia=composerImages.commit(composerImages.ticket('add'),item.media);
      renderMediaEditor();
      renderPreview();
      workspaceUI?.captureChanged();
      return;
    }
    if(!item.media.alt)return completeGalleryImage(item.media);
    try{await planGalleryImage(item.media);}
    catch(error){notify(error.message);}
    return;
  }
  const byId=new Map(items.map(item=>[item.id,item]));
  const visible=$$('#content [data-library-preview]').map(el=>byId.get(el.dataset.libraryPreview)).filter(Boolean);
  showGalleryPreview({
    items:visible,selected:item.id,dialog:$('#info-dialog'),showInfo,
    plan:id=>$$('#content [data-library-copy]').find(el=>el.dataset.libraryCopy===id)?.click()
  });
}

async function importDraftFolder(files){
  if(!files.length||!plannerLoaded||saving||document.querySelector('dialog[open]'))return;
  const run=++folderImportRun, navigation=ideaReuseNavigation;
  const current=()=>run===folderImportRun&&navigation===ideaReuseNavigation&&!saving&&
    !workspacePlannerReading&&!document.querySelector('dialog[open]');
  notify('Entwurfsordner wird geprüft …');
  try{
    const draft=await readFolderDraft(files,{current});
    if(!draft||!current())return;
    openComposer(null,null,true,{channels:[channel==='all'?'instagram':channel],timeZone:currentZone()});
    composerLabelState.title=draft.title;
    composerBaseText=draft.text;$('#post-text').value=draft.text;
    composerImages.reset(draft.mediaItems);composerMedia=composerImages.selected;
    renderMediaEditor();renderPreview();
    notify('Ordner im Editor geöffnet. Prüfe den Beitrag vor dem Speichern.');
  }catch(error){if(current())notify(error.message);}
}

function choosePlannerSearch(item){
  if(item.kind==='studio'){
    location.assign('./studio.html');
  }else if(item.kind==='page'){
    const page=plannerSearchPage(item.page);
    if(page)location.assign(page);
  }else if(item.kind==='view'||item.kind==='filter'){
    goView(item.view);
    if(item.kind==='filter'){
      if(view!=='media'){channel='all';postTag='';}
      if(view==='queue')queueStatus='all';
      if(view==='media')mediaQuery=item.query;else query=item.query;
      render();$('#search').focus();
    }
  }else if(!saving&&plannerLoaded){
    if(item.kind==='channel-post')startChannelDraft(item.id);
    else if(item.kind==='channel-account'&&config.enableHostedProviderCallbacks===true){
      const current=state.channels.find(option=>option.id===item.id);
      if(!current)return;
      goView('connections');
      connectionsPanel.focusAccount(current.platform??current.id,{channel:true});
    }else if(item.kind==='channel'&&state.channels.some(option=>option.id===item.id)){
      channel=item.id;query='';postTag='';queueStatus='all';queueMode='plan';
      goView('queue');$('#page-title').focus();
    }else if(item.kind==='media'){
      mediaKind='all';mediaQuery='';goView('media');
      $('#content [data-library-preview="'+CSS.escape(item.id)+'"]')?.click();
    }else if(item.kind==='post')openComposer(item.id);
    else if(item.kind==='idea')openIdea(item.id);
    else if(item.kind==='new-idea')openIdea();
    else if(item.kind==='new-post')openComposer();
  }
}

function openQueueCalendar(button){
  if(view!=='queue'||!plannerLoaded||saving||workspacePlannerReading||!button?.isConnected||!$('#content').contains(button)||document.querySelector('dialog[open]'))return;
  const key=button.dataset.queueDay,day=queueCalendarDay(key);
  if(!day)return;
  // Recheck current filters and planning, so a removed or time-stale row cannot navigate.
  try{if(!channelQueue(state,{channel,query,tag:postTag,status:queueStatus,journal}).rows.some(post=>post.calendarTime?.local.slice(0,10)===key))return;}catch{return;}
  try{history.pushState(null,'','#calendar');}catch{return;}
  anchor=day;range='week';calendarStatus=queueStatus;goView('calendar',key);
  $('#period-title').focus();
}
function openQueuePriority(button){
  if(view!=='queue'||!plannerLoaded||localFallback||saving||workspacePlannerReading||mediaLoading||channel==='all'||!button?.isConnected||!$('#content').contains(button)||document.querySelector('dialog[open]'))return;
  const post=state.posts.find(item=>item.id===button.dataset.queuePriority);
  if(!queuePriorityAvailable(state,post,channel)||!channelQueue(state,{channel,query,tag:postTag,status:queueStatus,journal}).rows.some(item=>item.id===post.id))return;
  queuePriorityUI?.open(post.id,channel);
}
document.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(typeof composerChannelMedia!=='undefined'&&composerChannelMedia&&(['remove-media','move-media-left','move-media-right','remove-variant-channel','edit-image','edit-saved-alt','apply-saved-alt','trim-video-start','trim-video-tail'].includes(button.dataset.action)||button.dataset.mediaKey))return;if(button.dataset.mediaKey){if(saving||(mediaLoading&&mediaBatchGeneration!==mediaGeneration)||savedAltEdit)return;invalidatePendingImageBatch();composerImages.select(button.dataset.mediaKey);refreshMediaFocus();return;}if(button.dataset.ideaId){openIdea(button.dataset.ideaId);return}if(button.dataset.prepareIdea){beginIdeaPost(button.dataset.prepareIdea);return}if(button.dataset.reuseIdea){await ideaReuseUI?.run(button.dataset.reuseIdea);return}if(button.dataset.composerFocus){if(saving||mediaLoading||!$('#composer').open)return;const target=button.dataset.composerFocus==='date'?$('#post-date'):button.dataset.composerFocus==='channels'?$('#composer-channels input'):null;if(target&&!target.disabled){target.focus({preventScroll:true});target.scrollIntoView({block:'center',behavior:'instant'});}return;}if(button.dataset.textTarget){switchTextTarget(button.dataset.textTarget,button.classList.contains('channel-check'));return}if(button.dataset.homeExpand){const key=button.dataset.homeExpand;if(['upcoming','overdue','review','drafts'].includes(key)){homeExpanded.has(key)?homeExpanded.delete(key):homeExpanded.add(key);render();$(`[data-home-expand="${key}"]`)?.focus();}return;}if(button.dataset.openDay){openPlannerDay(button);return;}if(button.dataset.homeView){channel='all';query='';postTag='';ideaTag='';calendarStatus='all';$('#search').value='';anchor=queueCalendarDay(button.dataset.homeDate)||zonedNow(currentZone());goView(button.dataset.homeView);return;}if(button.dataset.view){goView(button.dataset.view);return}if(button.dataset.queuePriority){openQueuePriority(button);return}if(button.dataset.postId){openComposer(button.dataset.postId);return}if(button.dataset.slotInstant||button.dataset.calendarHour){openCalendarAppointment(button);return}if(button.dataset.backlogStage||button.dataset.backlogLayout||button.dataset.backlogPlan||button.dataset.backlogHandoff){backlogAction(button);return}if(button.dataset.libraryPreview||button.dataset.libraryCopy||button.dataset.libraryKind||button.dataset.action==='library-reset'){await libraryAction(button);return}if(button.dataset.insightDay){const day=queueCalendarDay(button.dataset.insightDay);if(view==='insights'&&day){anchor=day;range='day';channel='all';postTag='';query='';calendarStatus='all';$('#search').value='';goView('calendar');}return}if(button.dataset.newDate){openComposer(null,button.dataset.newDate);return}if(button.dataset.channel){channel=channel===button.dataset.channel?'all':button.dataset.channel;goView('queue');return}if(button.dataset.range){range=button.dataset.range;rememberCalendarRange(range);render();return}switch(button.dataset.action){case'edit-channel-media':channelMediaUI?.open();break;case'previous-channel-media':case'next-channel-media':{const id=$('#preview-channel').value,items=composerChannelMedia?.[id]||[];channelPreviewIndex[id]=Math.max(0,Math.min(items.length-1,(channelPreviewIndex[id]||0)+(button.dataset.action==='previous-channel-media'?-1:1)));renderPreview(id);break;}case'date-shift':dateShiftUI?.open(periodPosts(relevantPosts()).map(post=>post.id));break;case'queue-calendar':openQueueCalendar(button);break;case'find-posting-time':if(!saving&&!mediaLoading&&queuePanel?.openSearch())$('#queue-panel').scrollIntoView({block:'nearest',behavior:'instant'});break;case'review-posting-times':if(!saving&&!mediaLoading&&state.channels.some(c=>c.id===button.dataset.reviewChannel))postingTimesUI?.open(button.dataset.reviewChannel);break;case'queue-clear':query='';postTag='';$('#search').value='';render();$('#search').focus();break;case'queue-drafts':query='';postTag='';$('#search').value='';goView('drafts');break;case'queue-times':postingTimesUI?.open(channel==='all'?null:channel);break;case'return-drafts':returnDraftsUI?.open(channelQueue(state,{channel,query,tag:postTag,status:queueStatus,journal}).rows.map(post=>post.id));break;case'queue-swap':queueSwapUI?.open(channelQueue(state,{channel,query,tag:postTag,status:queueStatus,journal}).rows.map(post=>post.id),channel);break;case'queue-reflow':queueReflowUI?.open(channel);break;case'new-idea':openIdea();break;case'ask-delete-idea':showInfo('Idee löschen?',`<p>Die gespeicherte Idee und ungespeicherte Änderungen werden entfernt. Du kannst die gespeicherte Idee anschließend kurz über „Rückgängig“ wiederherstellen.</p><div class="settings-actions"><button class="button subtle" data-action="close-info">Idee behalten</button><button class="button primary" data-action="delete-idea-confirm">Idee löschen</button></div>`);break;case'delete-idea-confirm':await deleteIdea();break;case'close-idea':askDiscardIdea();break;case'discard-idea':closeIdea();break;case'clear-idea-filters':ideaTag='';query='';$('#search').value='';render();dismissFilterMenu();break;case'reset-variant-confirm':{const id=button.dataset.variantChannel;delete composerVariantTexts[id];$('#info-dialog').close();switchTextTarget(id,true);$('#variant-announcement').textContent=`${CHANNELS.find(c=>c.id===id).name} verwendet wieder den Basistext.`;break}case'remove-variant-channel':{const id=button.dataset.variantChannel;delete composerVariantTexts[id];const input=$(`#composer-channels input[value="${id}"]`);if(input)input.checked=false;$('#info-dialog').close();switchTextTarget('base',true);$('#variant-announcement').textContent='Kanal und eigener Text entfernt.';break}case'manual-time':manualComposerTime();break;case'new-post':openComposer();break;case'new-draft':openComposer(null,null,true);break;case'replace-drafts':draftReplaceUI?.open(relevantPosts().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(post=>post.id));break;case'label-drafts':draftLabelsUI?.open(relevantPosts().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(post=>post.id));break;case'archive-drafts':archiveDraftsUI?.open(relevantPosts().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(post=>post.id));break;case'batch-drafts':draftBatchUI?.open(relevantPosts().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(post=>post.id));break;case'fill-draft-slots':draftBatchUI?.open((view==='queue'?channelQueue(state,{channel,query,tag:postTag,status:'draft',journal}).rows:filterPosts(state.posts,{channel,query,tag:postTag,status:'draft'})).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id)).map(post=>post.id));break;case'close-composer':askDiscard();break;case'close-info':$('#info-dialog').close();break;case'discard-composer':closeComposer();break;case'channels':showChannels();break;case'connections':if($('#info-dialog').open)$('#info-dialog').close();goView('connections');break;case'open-more':{const dialog=$('#more-dialog');dialog.showModal();dialog.querySelector('[aria-current="page"]')?.focus();break;}case'settings':if($('#more-dialog').open)$('#more-dialog').close();showSettings();break;case'close-more':$('#more-dialog').close();break;case'help':showHelp();break;case'preserve-video-original':await preserveVideoOriginal();break;case'open-preserved-original':openPreservedOriginal(button.dataset.originalId);break;case'trim-video-start':openVideoTail('start');break;case'trim-video-tail':openVideoTail();break;case'edit-saved-alt':openSavedAlt();break;case'cancel-saved-alt':cancelSavedAlt();break;case'apply-saved-alt':await applySavedAlt();break;case'edit-image':cancelSavedAlt();openImageStudio(true);break;case'previous-media':case'next-media':case'move-media-left':case'move-media-right':{if(saving||(mediaLoading&&mediaBatchGeneration!==mediaGeneration)||savedAltEdit)break;invalidatePendingImageBatch();const direction=['previous-media','move-media-left'].includes(button.dataset.action)?-1:1;if(button.dataset.action.startsWith('move'))composerImages.move(direction);else{const row=composerImages.rows[composerImages.index+direction];if(row)composerImages.select(row.key);}refreshMediaFocus(button.dataset.action);break;}case'remove-media':if(saving||(mediaLoading&&mediaBatchGeneration!==mediaGeneration))break;invalidatePendingImageBatch();cancelSavedAlt(false);composerMissingMedia=false;$('#workspace-missing-media').hidden=true;mediaGeneration++;mediaLoading=false;updateSaveAvailability();composerImages.remove();composerMedia=composerImages.selected;composerCover=null;refreshMediaFocus();break;case'archive-post':await archivePostAction('archive');break;case'copy-archive':await archivePostAction('copy',button.dataset.archiveId);break;case'delete-post':await deletePost();break;case'duplicate-post':await duplicatePost();break;case'split-draft':openDraftSplit();break;case'cancel-draft-split':closeDraftSplit();break;case'confirm-draft-split':await confirmDraftSplit(button.dataset.splitToken);break;case'export-calendar':downloadCalendar();break;case'export':exportData();break;case'open-folder-import':$('#folder-import-file').click();break;case'import-planning':if($('#info-dialog').open)$('#info-dialog').close();plannerImportUI?.open();break;case'save-timezone':await saveTimezone();break;case'clear-filters':channel='all';query='';postTag='';calendarStatus='all';$('#calendar-status').value='all';$('#search').value='';render();dismissFilterMenu();break}});
$('#composer-form').addEventListener('submit',e=>{e.preventDefault();savePost('scheduled')});$('#save-draft').addEventListener('click',()=>savePost('draft'));$('#post-text').addEventListener('input',handleTextInput);$('#composer-channels').addEventListener('change',handleChannelChange);$('#preview-channel').addEventListener('change',()=>renderPreview());$('#reset-variant').addEventListener('click',askResetVariant);$('#media-editor').addEventListener('input',e=>{if(!composerChannelMedia&&e.target.id==='media-alt'&&!imageAltIsReadOnly(composerMedia)){invalidatePendingImageBatch();composerImages.updateAlt(e.target.value);composerMedia=composerImages.selected;renderPreview()}});$('#add-video').addEventListener('click',()=>{if(!composerChannelMedia&&!saving&&!mediaLoading)$('#video-file').click();});$('#video-file').addEventListener('change',e=>{const file=e.target.files[0];e.target.value='';void readVideo(file);});$('#add-media').addEventListener('click',()=>openImageStudio());$('#add-media-batch').addEventListener('click',()=>{if(!composerChannelMedia&&!saving)$('#media-files').click();});$('#media-files').addEventListener('change',e=>{const files=Array.from(e.target.files||[]);e.target.value='';void readMediaBatch(files);});$('#media-file').addEventListener('change',e=>{cancelSavedAlt();readMedia(e.target.files[0]);});$('#composer').addEventListener('cancel',e=>{if(e.target!==$('#composer'))return;e.preventDefault();askDiscard()});$('#composer').addEventListener('click',e=>{if(e.target===$('#composer')){const rect=$('#composer').getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)askDiscard()}});$('#search').addEventListener('input',e=>{if(view==='media')mediaQuery=e.target.value;else query=e.target.value;render()});$('#post-label-filter').addEventListener('change',e=>{postTag=e.target.value===''?'':JSON.parse(e.target.value);render()});$('#channel-filter').addEventListener('change',e=>{channel=e.target.value;render()});$('#calendar-status').addEventListener('change',event=>{calendarStatus=event.target.value;render()});$('#jump-date').addEventListener('change',event=>{if(/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)){anchor=new Date(`${event.target.value}T12:00`);render()}});$('#today').addEventListener('click',()=>{anchor=zonedNow(currentZone());render()});$('#previous').addEventListener('click',()=>stepCalendar(-1));$('#next').addEventListener('click',()=>stepCalendar(1));$('#toast-close').addEventListener('click',()=>{$('#toast').hidden=true;undoAction=null});$('#toast-undo').addEventListener('click',async()=>{const action=undoAction;undoAction=null;$('#toast').hidden=true;if(action)await action()});
document.addEventListener('keydown',event=>plannerKey(event,document,view,openComposer,openIdea));
window.addEventListener('beforeunload',e=>{if(splitPending||imageStudio.hasPendingWork||postingTimesUI?.dirty||($('#composer').open&&(workspaceUI?.hasUnsavedLocalInput||initialEditor!==editorSnapshot()))||($('#idea-dialog').open&&initialIdeaEditor!==ideaEditorSnapshot())){e.preventDefault();e.returnValue=''}});
$('#draft-grouping').addEventListener('change',event=>{if(view!=='drafts'||!['none','labels'].includes(event.target.value))return;draftGrouping=event.target.value;render();$('#draft-grouping').focus();});
$('#idea-form').addEventListener('submit',e=>{e.preventDefault();saveIdea()});$('#prepare-idea').addEventListener('click',()=>saveIdea(true));$('#idea-dialog').addEventListener('cancel',e=>{e.preventDefault();askDiscardIdea()});document.addEventListener('change',e=>{if(e.target.name==='queue-status'&&(e.target.checked||e.target.tagName==='SELECT')&&Object.hasOwn(QUEUE_STATUSES,e.target.value)){queueStatus=e.target.value;render();$('#queue-status')?.focus();return;}if(e.target.id==='journal-filter'&&view==='queue'&&queueMode==='journal'&&Object.hasOwn(JOURNAL_FILTERS,e.target.value)){journalFilter=e.target.value;renderJournalChange();$('#journal-filter')?.focus();return;}if(e.target.id==='idea-label-filter'){ideaTag=e.target.value===''?'':JSON.parse(e.target.value);render();$('#idea-label-filter').focus();}});
hydrateIcons();
$('#post-zone').addEventListener('change',()=>{$('#post-date').min=dateKey(zonedNow($('#post-zone').value));composerTimeChanged();renderPreview()});
queuePanel=createSavedQueuePanel({
  container:$('#queue-panel'),disclosure:$('#composer-actions'),getState:()=>state,isBusy:()=>saving||mediaLoading,
  getPost:()=>({...editorPost(),id:editingId||`composer-${composerGeneration}`,status:state.posts.find(p=>p.id===editingId)?.status||'draft',scheduledAt:$('#post-date').value&&$('#post-time').value?`${$('#post-date').value}T${$('#post-time').value}`:null,timeZone:$('#post-zone').value,mediaItems:composerImages.items,cover:composerCover,...composerTiming.snapshot}),
  onSettings:()=>postingTimesUI?.open(state.channels.find(c=>editorPost().channels.includes(c.id)&&!c.postingSchedule)?.id||editorPost().channels[0]),
  onApply:post=>{$('#calendar-reschedule-summary').hidden=true;composerTiming.select(post);$('#post-date').value=post.scheduledAt.slice(0,10);$('#post-time').value=post.scheduledAt.slice(11);populateZoneSelect($('#post-zone'),post.timeZone);renderPreview();}
});
for(const selector of ['#post-date','#post-time'])$(selector).addEventListener('input',composerTimeChanged);

try{state=await loadInitialState(store);plannerLoaded=true}catch(error){state=normalizeState({schemaVersion:2,revision:0,channels:CHANNELS.map(({id,name,handle,color})=>({id,platform:id,name,handle,color,enabled:true,connectionStatus:'manual',postingSchedule:null})),settings:{timezone:config.timezone||defaultTimeZone()},posts:[]});if(store!==browserStore){showInfo('Planung konnte nicht geladen werden',`<p><a href="/post-groups.html">Kanalstatus ansehen</a></p><p>${esc(error?.message||'Der Speicher ist gerade nicht erreichbar.')}</p><p>Damit keine vorhandenen Daten überschrieben werden, ist das Speichern vorerst gesperrt. Lade die Seite erneut, sobald die Verbindung wieder verfügbar ist.</p>`);store.save=async()=>{throw new Error('Bitte lade die Seite neu, bevor du Änderungen speicherst.')};}else{localFallback=true;showInfo('Speicheradapter fehlt',`<p>${esc(error?.message||'Der serverseitige Speicheradapter ist nicht verfügbar.')}</p><p>Speichern bleibt gesperrt. Starte den vollständigen lokalen Planer mit seinem Serveradapter.</p>`);store.save=async()=>{throw new Error('Der serverseitige Speicheradapter fehlt. Speichern ist gesperrt.')}}}
const aiPost=plannerLoaded&&!localFallback?takePost():null;
const studioDraftLink=/^#drafts\?post=(studio-[A-Za-z0-9_-]{1,93}|review-[a-f0-9-]{36}-[0-9]{1,12})$/.exec(location.hash)?.[1];
const queuePostLink=/^#queue\?post=([A-Za-z0-9_-]{1,100})$/.exec(location.hash)?.[1];
if(queuePostLink){
  view='queue';
  queueStatus=queueStatusForPost(queuePostLink);
}
const initialYoutubeReference=config.enableHostedProviderCallbacks===true && !location.search &&
  (location.hash.startsWith('#youtube-planner=')||youtubeReceiptId(location.hash)) ? location.hash : null;
if(initialYoutubeReference)view='queue';
if(studioDraftLink)view='drafts';
// Resolve navigation to a registered view. A URL can never supply an arbitrary view ID.
function captureAutopilot(){
  if(!config.enableHostedProviderCallbacks||!plannerLoaded||localFallback||config.storageMode!=='server')return false;
  autopilotStart=location.hash==='#markt'?{market:true}:location.hash==='#morgen'?{morning:true}:autopilotEntry(location.hash);
  if(!autopilotStart)return false;
  view='home';return true;
}
if(!aiPost&&!returningToQueue)captureAutopilot();
const trialRoute=location.hash==='#experiments';
const faqTopic=/^#faq=([a-z]+)$/.exec(location.hash)?.[1];
const viewFromHash=()=>Object.keys(plannerViews).find(id=>location.hash==='#'+id);
view=viewFromHash()??view;
if(returningToQueue && plannerLoaded){
  view='queue';
  queueStatus=queueStatusForPost(returningToQueue.postId);
}
anchor=zonedNow(currentZone());
const upcoming=calendarPosts(state.posts.filter(p=>p.status==='scheduled'),currentZone()).find(p=>p.calendarTime.local.slice(0,10)>=dateKey(zonedNow(currentZone())));if(upcoming)anchor=new Date(`${upcoming.calendarTime.local.slice(0,10)}T12:00`);
if(config.storageMode==='server'&&plannerLoaded){
  $('#schedule-post').innerHTML=icon('calendar')+esc(config.scheduleButtonLabel||'Im Kalender einplanen');
}
if(!plannerLoaded){
  const notice=$('.storage-note');
  notice.textContent='Speicher nicht verfügbar. Seite neu laden.';
  notice.hidden=false;
}
if(config.environmentLabel){const badge=$('.topbar-right .demo-chip');badge.textContent=config.environmentLabel;badge.hidden=false;}
window.addEventListener('hashchange',()=>{ideaReuseNavigation++;const target=viewFromHash();if(target){view=target;render();if(queueCalendarReturnDay){if(view==='calendar')$('#period-title').focus();else if(view==='queue')($('#content [data-queue-day="'+queueCalendarReturnDay+'"]')||$('#queue-status')||$('#main')).focus();else queueCalendarReturnDay=null;}}});
range=loadCalendarRange();
if(range==='day')anchor=zonedNow(currentZone());
render();
$('.app-shell').inert=false;
$('#planner-loading').remove();
if(plannerLoaded&&trialRoute)showCampaigns(null,null,true);
if(plannerLoaded&&Object.hasOwn(communityTopics,faqTopic)){
  const topic=communityTopics[faqTopic];
  showCampaigns({title:topic,body:'Häufige Fragen aus der Community zu „'+topic+'“. ',goal:'Häufige Fragen zu „'+topic+'“ beantworten.'});
}
window.addEventListener('hashchange',()=>{
  if((location.hash.startsWith('#autopilot')||location.hash==='#morgen'||location.hash==='#markt')&&captureAutopilot())render();
});
window.addEventListener('hashchange',openYoutubeReference);
// render() normalizes the fragment to #queue. Resolve a copied link from the
// captured initial value, including when the page loaded in a new tab.
if(initialYoutubeReference){
  const receipt=youtubeReceiptId(initialYoutubeReference);
  if(receipt)void openYoutubeReceipt(receipt);
  else void openYoutubePlanner(initialYoutubeReference);
}
if(batchReturn){
  if(view==='queue'&&plannerLoaded&&deliveryCheck){
    const plan=state;
    void batchReturn.resume(deliveryCheck,{
      current:snapshot=>batchQueueCurrent(plan,snapshot,String(plan.revision))&&!document.querySelector('dialog[open]'),
      open:ref=>{connectBatchPost(ref.postId,String(ref.revision),ref);return true;},
      unavailable:()=>notify('Der Plan wurde geändert oder konnte nicht geprüft werden. Prüfe den Termin erneut.')
    });
  }else batchReturn.cancel();
}
if(queuePostLink && plannerLoaded && (!batchReturn||batchReturn.active)){
  const row=$('#content [data-post-id="'+queuePostLink+'"]');
  if(row){
    row.focus({preventScroll:true});
    row.scrollIntoView({block:'center',behavior:'instant'});
  } else notify('Der Beitrag ist nicht mehr in der Queue.');
}

const pageDisclosures=[$('#workspace-tools'),$('#planning-filters'),$('#nav-library')];
$('#nav-library').addEventListener('click',event=>{
  if(event.target.closest('button,a'))$('#nav-library').open=false;
});
document.addEventListener('click',event=>{
  if(document.querySelector('dialog[open]'))return;
  for(const disclosure of pageDisclosures){
    if(!disclosure.contains(event.target))disclosure.open=false;
  }
});
for(const disclosure of pageDisclosures){
  disclosure.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!disclosure.open)return;
    event.preventDefault();
    disclosure.open=false;
    disclosure.querySelector('summary').focus();
  });
}

createPlannerSearch({
  dialog:$('#planner-search-dialog'),
  launcher:$('#open-planner-search'),
  getState:()=>state,
  isAvailable:()=>plannerLoaded,
  isHosted:()=>config.enableHostedProviderCallbacks===true,
  onChoose:choosePlannerSearch
});

document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
     !['calendar','list'].includes(view)||document.querySelector('dialog[open]')||
     pageDisclosures.some(disclosure=>disclosure.open)||
     document.activeElement?.closest('input, select, textarea, [contenteditable="true"]'))return;
  const shortcut={
    arrowleft:'#previous',arrowright:'#next',t:'#today',
    d:'[data-range="day"]',w:'[data-range="week"]',m:'[data-range="month"]'
  }[event.key.toLowerCase()];
  if(shortcut){event.preventDefault();$(shortcut).click();}
});
$('#folder-import-file').addEventListener('change',event=>{
  const files=[...event.target.files];
  event.target.value='';
  void importDraftFolder(files);
});

$('#content').addEventListener('change',event=>{
  const days=Number(event.target.value);
  if(view!=='insights'||event.target.id!=='insights-period'||!insightPeriods.includes(days))return;
  insightsDays=days;render();$('#insights-period').focus();
});
$('#content').addEventListener('click',event=>{
  const analysis=event.target.closest('a[data-studio-analysis]');
  if(view!=='insights'||!analysis)return;
  stageStudioAnalysis(analysis.dataset.studioAnalysis);
});

$('#variant-tabs').addEventListener('keydown',event=>{const tabs=$$('#variant-tabs [role="tab"]'),current=tabs.indexOf(document.activeElement);if(current<0)return;let index=current;if(event.key==='ArrowRight')index=(current+1)%tabs.length;else if(event.key==='ArrowLeft')index=(current-1+tabs.length)%tabs.length;else if(event.key==='Home')index=0;else if(event.key==='End')index=tabs.length-1;else return;event.preventDefault();switchTextTarget(tabs[index].dataset.textTarget)});

workspaceUI=createWorkspaceUI({statusContainer:$('#workspace-status'),dialog:$('#workspace-dialog'),openButton:$('#open-workspaces'),capture:captureWorkspacePayload,canRestore:canRestoreWorkspace,refreshPlanner:refreshWorkspacePlanner,applyRestore:applyWorkspaceRestore,onStatusChange:()=>{if($('#composer').open){updateDraftSplitAvailability();updateChannelMediaAvailability();}}});
void workspaceUI.init();
for(const type of ['input','change'])$('#composer-form').addEventListener(type,()=>{if(!saving&&!workspaceRestoring)workspaceUI.captureChanged();});
$('#workspace-without-image').addEventListener('click',()=>{if(saving)return;composerMissingMedia=false;$('#workspace-missing-media').hidden=true;workspaceUI.captureChanged();});

postingTimesUI=createPostingTimesUI({createTimingPanel,fallbackFocus:()=>$('#composer').open?$('#post-date'):view==='insights'?$('#insights-period'):$('#open-posting-times'),dialog:$('#posting-times-dialog'),openButton:$('#open-posting-times'),getState:()=>state,isBusy:()=>saving||workspacePlannerReading||mediaLoading,
  saveState:async next=>{if(saving)throw Error('Eine Speicherung läuft noch.');saving=true;if($('#composer').open)setComposerBusy(true);try{const saved=normalizeState(await store.save(normalizeState(next)));state=saved;render();queuePanel?.invalidate();if($('#composer').open)renderTimingStatus();return saved;}finally{saving=false;if($('#composer').open)setComposerBusy(false);}},
  onSaved:()=>{queuePanel?.invalidate({force:true});if($('#composer').open)renderTimingStatus();}
});

const mobileComposer=matchMedia('(max-width:760px)');
function composerPreviewIsCurrent(){
  const body=$('#composer .composer-body'),preview=$('#composer-preview');
  if(document.activeElement?.closest('.schedule-card'))return false;
  const scroller=body.scrollHeight>body.clientHeight+1?body:$('#composer-form');
  const viewport=scroller.getBoundingClientRect(),panel=preview.getBoundingClientRect();
  const visible=panel.bottom>viewport.top&&panel.top<viewport.bottom;
  const atBottom=scroller.scrollTop>1&&scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2;
  return visible&&(preview.contains(document.activeElement)||panel.top<=viewport.top+16||atBottom);
}
function updateComposerPreviewShortcut(atPreview=composerPreviewIsCurrent()){
  const shortcut=$('#show-composer-preview'),target=atPreview?'post-text':'composer-preview';
  if(shortcut.getAttribute('aria-controls')===target)return;
  shortcut.setAttribute('aria-controls',target);
  shortcut.setAttribute('aria-label',atPreview?'Zurück zum Text':'Vorschau');
  shortcut.innerHTML=atPreview?icon('arrow-left')+'Zum Text':icon('eye')+'Vorschau';
}
$('#show-composer-preview').addEventListener('click',event=>{
  const atPreview=event.currentTarget.getAttribute('aria-controls')==='post-text';
  const target=$(atPreview?'#post-text':'#composer-preview');
  target.scrollIntoView({block:atPreview?'center':'start'});
  target.focus({preventScroll:true});
  updateComposerPreviewShortcut(!atPreview);
});
$('#composer').addEventListener('close',()=>updateComposerPreviewShortcut(false));
for(const scroller of [$('#composer .composer-body'),$('#composer-form')]){
  scroller.addEventListener('scroll',()=>{if(mobileComposer.matches&&$('#composer').open)updateComposerPreviewShortcut();},{passive:true});
}
$('#edit-composer-schedule').addEventListener('click',event=>{
  const field=$('#post-date');
  const target=field.readOnly?($('#schedule-binding-status button')||field):field;
  target.scrollIntoView({block:'center'});
  target.focus({preventScroll:true});
  updateComposerPreviewShortcut(false);
  if(event.isTrusted&&mobileComposer.matches&&!field.readOnly&&!field.disabled){
    try{field.showPicker?.();}
    catch{
      // Unsupported native activation leaves the focused date input available.
    }
  }
});

installVisualEditor({textarea:$('#post-text'),card:$('#visual-text-card'),modeButton:$('#visual-mode'),modeLabel:$('#visual-mode-label')});
$('#attachment-review').addEventListener('click',handleAttachmentReviewAction);
for(const preview of [$('#media-strip'),$('#preview-cover')])preview.addEventListener('load',event=>{
  if(event.target.tagName==='IMG'&&$('#composer').open)renderComposerAttachmentReview();
},true);

plannerImportUI=createPlannerImportUI({dialog:$('#planner-import-dialog'),getState:()=>state,canOpen:()=>!!state&&!saving&&!$('#composer').open&&!$('#idea-dialog').open,save:async(next,expectedInstants,{requireFuture=false}={})=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{const saved=normalizeState(await store.save(next,{expectedInstants,requireFuture}));state=saved;render();queuePanel?.invalidate();return saved;}finally{saving=false;}}});


// The clock only marks stale display. A new render requires the user's explicit click.
installPlanningClock({
  content:$('#content'),notice:$('#planning-clock-notice'),message:$('#planning-clock-message'),button:$('#refresh-planning-clock'),focusTarget:$('#main'),
  readKey:now=>planningClockKey(state,now),renderedAt:()=>$('#content').dataset.planningRenderedAt,
  isRelevant:()=>plannerLoaded&&['home','queue','calendar','list'].includes(view),
  isBlocked:()=>saving||mediaLoading||workspacePlannerReading||!!document.querySelector('dialog[open]'),
  refresh:()=>render()
});

// Reuse only owned images already referenced by the loaded planning, without another upload.
savedImagePicker=createSavedImagePicker({
  getCatalog:()=>savedImageCatalog(galleryState(),{available:plannerLoaded&&!localFallback}),canOpen:canChooseSavedImage,onChoose:applySavedImage,
  fallbackFocus:()=>{if($('#composer').open)$('#choose-saved-image').focus();else $('#main').focus();}
});
savedTextPicker=createSavedTextPicker({getCatalog:()=>savedTextCatalog(state,CHANNELS,{available:plannerLoaded&&!localFallback}),canOpen:canChooseSavedText,onChoose:applySavedText,onClose:closeSavedTexts});
$('#compose-link').onclick=()=>{
  const saved=state.posts.find(p=>p.id===editingId);
  if(!saved||saving)return;
  const current=editorPost(),channels=saved.channels.filter(id=>current.channels.includes(id));
  openResults({posts:[{...saved,...current,channels}],zone:currentZone(),only:saved.id,
    channel:channels.includes(activeTextTarget)?activeTextTarget:channels[0],
    apply:row=>{
      const post=editorPost();
      if(saving||post.id!==saved.id||!post.channels.includes(row.channel))throw Error('Beitrag oder Kanäle haben sich geändert.');
      const text=insertAttribution(effectiveText(post,row.channel),row);
      const target=CHANNELS.find(c=>c.id===row.channel);
      if(!target||characterCount(text)>target.limit)throw Error('Der Beitrag ist mit Link zu lang. Bitte zuerst kürzen.');
      switchTextTarget(row.channel,true);applyCaption(text);
    }});
};
$('#choose-saved-text').addEventListener('click',()=>openSavedTexts());
postTemplatePicker=createPostTemplatePicker({enableCustom:config.enableLocalPostTemplates===true,canOpen:canChooseSavedText,onChoose:applyComposerText,onClose:closeSavedTexts});
$('#choose-post-template').addEventListener('click',()=>openSavedTexts('template'));
installComposerAI({
  dialog:$('#composer-ai-dialog'),launcher:$('#open-composer-ai'),composer:$('#composer'),
  getContext:()=>{
    const input=$('#post-text');
    if(saving||mediaLoading||workspacePlannerReading||workspaceRestoring||splitPending||!$('#composer').open||
      input.disabled||input.readOnly||document.querySelector('dialog[open]:not(#composer):not(#composer-ai-dialog)'))return null;
    const channel=CHANNELS.find(item=>item.id===activeTextTarget);
    return {generation:composerGeneration,target:activeTextTarget,source:input.value,brands:composerBrands,
      channels:channel?[channel.id]:inheritedChannels(editorPost()),label:channel?`Text für ${channel.name}`:'Basistext'};
  },
  onApply:text=>{
    const input=$('#post-text'),previous=input.value;
    const base=composerBaseText,variants={...composerVariantTexts};
    input.value=text;
    try{handleTextInput();}
    catch(error){composerBaseText=base;composerVariantTexts=variants;input.value=previous;try{renderPreview();}catch{}throw error;}
  }
});
$('#composer').addEventListener('close',()=>{if(!$('#composer').open){savedTextPicker.close({restoreFocus:false});postTemplatePicker.close({restoreFocus:false});}});
$('#choose-saved-image').addEventListener('click',()=>openSavedImages());
$('#composer').addEventListener('close',()=>savedImagePicker.close({force:true}));

const editorTimeLocked=()=>saving||mediaLoading||workspaceRestoring||workspacePlannerReading||
  composerTiming.snapshot.scheduleBinding||composerTiming.snapshot.needsReplan;
editorSlotCheck({posts:()=>state.posts,editing:()=>editingId,locked:editorTimeLocked});
if(plannerLoaded&&!localFallback&&config.storageMode==='server'){
  editorSets({locked:()=>editorTimeLocked()||!!composerChannelMedia});
}
$('#generate-post-image').addEventListener('click',()=>{
  if(!$('#composer').open||saving||mediaLoading||composerChannelMedia)return;
  if(composerImages.length>=10||composerImages.items.some(isVideoMedia)){
    notify('Bis zu zehn Bilder oder ein Video pro Beitrag.');return;
  }
  const generation=composerGeneration;
  const target=$('#post-text');
  const original=target.value;
  const textTarget=activeTextTarget;
  if(composerBrands?.busy)return notify('Marken werden geladen.');
  openAIDesk({mode:'image',brands:composerBrands,inEditor:true,imageLabel:'Bild hinzufügen',target,source:original,channels:editorPost().channels,
    attach:async(media,caption)=>{
      if(!$('#composer').open||composerGeneration!==generation||textTarget!==activeTextTarget||
        saving||mediaLoading||composerChannelMedia||original!==target.value)throw Error('Beitrag wurde geändert. Bitte Bild herunterladen.');
      if(!await openSavedImages([media]))throw Error('Bild in der Mediathek gespeichert. Bitte erneut auswählen.');
      if(original!==caption)applyCaption(caption);
    }
  });
});
$('#idea-ai').addEventListener('click',()=>openAIDesk({task:'Ideen',target:$('#idea-text'),source:$('#idea-text').value}));
let padSession=null;
const homePad=installLaunchpad($('#content'),currentZone,seed=>{
  if(view!=='home'||calendarRescheduleBusy(seed.action==='ai-image'))return false;
  const {day,clock,channels,zone,action}=seed;
  if(action==='ai'){openPlannerAI();return false}
  openComposer(null,day,false,{channels,timeZone:zone,appointment:{local:day+'T'+clock},seed});
  if(!$('#composer').open)return false;
  padSession={generation:composerGeneration,token:seed.token};
  if(action==='draft')void savePost('draft');
  if(action==='files'){
    if(isVideoMedia(seed.files[0]))void readVideo(seed.files[0]);
    else void readMediaBatch(seed.files);
  }
  if(action==='video')$('#add-video').click();
  if(action==='image')$('#add-media').click();
  return true;
},{posts:()=>state.posts,enabled:plannerLoaded&&!localFallback&&config.storageMode==='server'});
function applyCaption(text){
  const field=$('#post-text');
  field.value=text;
  field.dispatchEvent(new Event('input',{bubbles:true}));
}
$('#daily-jump').onclick=()=>{
  const target=$('#daily-title');
  if(!target)return;
  target.focus({preventScroll:true});
  $('#daily-home').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
};
$('#ai-plan').onclick=()=>openEditorialPlan();
async function saveEditorialDrafts(drafts,brands,revision,zone,scheduled=false){
  if(saving||workspacePlannerReading||revision!==state.revision||zone!==currentZone())
    throw Error('Planung geändert. Bitte den aktuellen Stand prüfen.');
  saving=true;
  try{
    const combined=[...state.posts,...drafts];
    const posts=scheduled?calendarBatch(combined,state.channels,drafts.map(d=>d.id)):combined;
    const ok=await persist({...state,posts},{requireReceipt:config.storageMode==='server'&&!localFallback});
    if(!ok||!drafts.every(d=>state.posts.some(p=>p.id===d.id&&(scheduled?
      p.status==='scheduled'&&p.scheduledInstant===proposalTime(d,zone).instant:p.status==='draft'))))
      throw Error('Speicherung nicht bestätigt. Bitte vor erneutem Speichern den Stand prüfen.');
    if(brands?.id)try{await brands.bind(drafts.map(d=>d.id))}
    catch{notify('Beiträge gespeichert. Markenzuordnung bitte in den Beiträgen prüfen.');return false}
    return true;
  }finally{saving=false}
}
function refreshBriefing(){
  if(view==='home'&&plannerLoaded&&!localFallback&&config.enableHostedProviderCallbacks)
    void showDaily($('#daily-tasks'),{posts:state.posts,zone:currentZone(),campaigns:showCampaigns});
}
function showCampaigns(source=null,selected=null,experiments=false){
  if(calendarRescheduleBusy())return;
  let revision=state.revision;
  const zone=currentZone();
  const open=experiments?openExperiments:source?.bundle?openRelease:openCampaigns;
  open({posts:state.posts,zone,channels:state.channels,source,selected,plan:openEditorialPlan,changed:refreshBriefing,show:id=>showCampaigns(null,id),
    experiments:()=>showCampaigns(null,null,true),
    async commit(drafts,brands){
      const assigned=await saveEditorialDrafts(drafts,brands,revision,zone);
      revision=state.revision;
      if(!assigned)notify('Entwürfe gespeichert. Bitte die Marke im Editor erneut wählen.');
      render();
      return state.posts;
    },
    edit:id=>{
      const post=state.posts.find(p=>p.id===id);
      if(!post||calendarRescheduleBusy())return;
      const appointment=proposalTime(post,currentZone());
      openComposer(id,appointment?.local.slice(0,10),false,appointment?{timeZone:currentZone(),appointment}:null);
    },
    async schedule(ids){
      if(saving||workspacePlannerReading||revision!==state.revision||zone!==currentZone())
        throw Error('Planung geändert. Bitte den aktuellen Stand prüfen.');
      const posts=calendarBatch(state.posts,state.channels,ids);
      saving=true;
      try{
        const ok=await persist({...state,posts},{requireReceipt:true});
        if(!ok||!ids.every(id=>{
          const before=posts.find(p=>p.id===id);
          const expected=zonedInstant(before.scheduledAt,before.timeZone).toISOString();
          return state.posts.some(p=>p.id===id&&p.status==='scheduled'&&p.scheduledInstant===expected);
        }))
          throw Error('Terminierung nicht bestätigt. Bitte Kalender prüfen.');
        const first=state.posts.filter(p=>ids.includes(p.id)).map(p=>p.scheduledInstant).sort()[0];
        anchor=zonedNow(zone,new Date(first));range='week';channel='all';postTag='';query='';calendarStatus='all';
        goView('calendar');notify(ids.length+' Termine im Kalender · kein automatischer Versand');
      }finally{saving=false}
    }
  });
}
function openEditorialPlan(openWeek=false,radar=null){
  if(calendarRescheduleBusy())return;
  const revision=state.revision,zone=currentZone();
  openAIPlan({zone,channels:state.channels,channel,posts:state.posts,openWeek,radar,warn:notify,
    refreshWeekly:action=>{
      if(action==='enable')notify('Wochenplan aktiviert. Vorschläge erscheinen in der Übersicht.');
      if(view==='home'){void showWeeklyHome($('#weekly-home'),openEditorialPlan);void homeMorning?.refresh()}
    },
    setup:()=>openAIDesk({mode:'settings',source:'',target:null}),
    async commit(drafts,brands,scheduled){
      const first=drafts.map(p=>proposalTime(p,zone).local).sort()[0];
      const assigned=await saveEditorialDrafts(drafts,brands,revision,zone,scheduled);
      anchor=new Date(first.slice(0,10)+'T12:00');range='week';channel='all';postTag='';query='';calendarStatus='all';
      goView('calendar');
      if(assigned)notify(drafts.length+(scheduled?' eingeplant':' Entwürfe im Kalender')+' · kein Versand');
    }
  });
};
$('#content').addEventListener('click',event=>{
  if(view==='archive'&&!saving){
    const control=event.target.closest('button');
    if(control?.hasAttribute('data-archive-retry')){archiveBrowser.hide();render();}
    else if(control?.dataset.archivePage&&archiveBrowser.turn(control.dataset.archivePage))render();
    return;
  }
  const jump=event.target.closest('[data-jump-proposal]')?.dataset.jumpProposal;
  if(jump&&!calendarRescheduleBusy()){anchor=new Date(jump+'T12:00');render();return}
  const id=event.target.closest('[data-proposal]')?.dataset.proposal;
  if(!id||calendarRescheduleBusy())return;
  const post=state.posts.find(p=>p.id===id);
  const appointment=proposalTime(post,currentZone());
  if(appointment)openComposer(id,appointment.local.slice(0,10),false,{timeZone:currentZone(),appointment});
});
registerAIComposer(()=>{
  const start=view;
  const fromHome=start==='home';
  const context=fromHome?homePad.aiContext():null;
  const empty=()=>Error('Editor gerade nicht verfügbar. Bitte erneut versuchen.');
  function draft(text='',brandId=null){
    if(start!==view||calendarRescheduleBusy(true))throw empty();
    if(context&&!context.stillCurrent())throw Error('Der Ausgangstext hat sich geändert. Bitte den Vorschlag kopieren.');
    const target=fromHome?homePad.edit():'base';
    if(!fromHome)openComposer();
    if(!$('#composer').open)throw empty();
    if(target!=='base')switchTextTarget(target,true);
    if(brandId)void composerBrands.refresh(brandId);
    if(text!==$('#post-text').value)applyCaption(text);
  }
  return {
    ...context,draft,
    imageLabel:'Beitrag planen',
    attach:async(media,caption,brandId)=>{
      draft(caption,brandId);
      try{
        if(!await openSavedImages([media]))throw Error('Bild bitte aus der Mediathek auswählen.');
      }catch(error){closeComposer();throw error;}
    }
  };
});
installDraftViewer($('#content'),{
  drafts:()=>{
    if(!plannerLoaded)return [];
    if(view==='home')return homeOverview(state).drafts;
    if(view!=='drafts')return [];
    const order=$$('.draft-tile [data-watch]').map(button=>button.dataset.watch);
    return draftSequence(relevantPosts(),order);
  },
  initialChannel:()=>view==='drafts'?channel:null,
  edit:(id,plan,target)=>{
    if(calendarRescheduleBusy())return;
    if(plan){
      const slot=view==='home'?homePad.slot:defaultSlot(currentZone(),new Date());
      openComposer(id,slot.day,false,{timeZone:currentZone(),appointment:{local:slot.day+'T'+clockValue(slot.minute)}});
    }
    else openComposer(id);
    if(target&&$('#composer').open)switchTextTarget(target,true);
  }
});
connectDraftShelf($('#content'),{
  context:()=>['calendar','home'].includes(view)&&!calendarRescheduleBusy()?
    {posts:state.posts,range:view==='home'?'home':range,day:dateKey(anchor),zone:currentZone(),slot:view==='home'?homePad.slot:null}:null,
  open:openComposer
});
createCalendarRescheduler({container:$('#content'),dialog:$('#calendar-reschedule-dialog'),getContext:()=>({view,range,anchor:dateKey(anchor),channel,query,postTag,calendarStatus,zone:currentZone(),revision:state.revision,storeRevision:store.plannerRevision}),getPost:id=>state.posts.find(p=>p.id===id),isBusy:calendarRescheduleBusy,onApply:applyCalendarReschedule,onError:message=>notify(message),fallbackFocus:()=>$('#main')});

for(const type of ['input','change'])$('#composer-form').addEventListener(type,event=>{if(['post-date','post-time','post-zone'].includes(event.target.id))$('#calendar-reschedule-summary').hidden=true;});

$('#channel-split-dialog').addEventListener('cancel',event=>{event.preventDefault();closeDraftSplit();});
$('#channel-split-dialog').addEventListener('close',()=>{if(!$('#channel-split-dialog').open&&!splitPending){splitPreview=null;splitToken++;}});
$('#composer-form').addEventListener('input',updateDraftSplitAvailability);
$('#composer-form').addEventListener('change',updateDraftSplitAvailability);

// A dedicated intent keeps the displayed canonical draft batch intact through one CAS write.
function channelMediaContext(){
 const w=workspaceUI?.controller?.snapshot;
 return {state,postId:editingId,revision:store.plannerRevision,savedRevision:composerSavedRevision,generation:composerGeneration,editor:editorSnapshot(),initialEditor,open:$('#composer').open,restored:composerRestoredWorkspace,busy:!plannerLoaded||channelMediaFenced||saving||mediaLoading||workspacePlannerReading||workspaceRestoring||splitPending||splitNeedsReload||!!savedAltEdit||composerMissingMedia||imageStudio.hasPendingWork||!!w?.pendingWrite||!!w?.workspace||['saving','checking','closing','uncertain','conflict'].includes(w?.phase)||!!document.querySelector('dialog[open]:not(#composer):not(#channel-media-dialog)')||typeof store.changeChannelMedia!=='function'};
}
function variantMediaOffer(){
  if(!plannerLoaded||!$('#composer').open||deliveryStatus()!=='draft'||activeTextTarget==='base'||
      store.mutationRequiresReload||channelMediaFenced||typeof store.changeChannelMedia!=='function')return null;
  const ids=editorPost().channels;
  if(ids.length<2||!ids.includes(activeTextTarget)||composerTiming.snapshot.needsReplan||
      composerTiming.snapshot.scheduleBinding||composerIdeaFingerprint)return null;
  const context=channelMediaContext();
  const unchanged=!context.restored&&context.editor===initialEditor&&
    state.posts.some(post=>post.id===editingId&&post.status==='draft');
  return {target:activeTextTarget,save:!unchanged,blocked:unchanged&&!channelMediaEligible(context)};
}

function updateVariantMedia(){
  const button=$('#variant-media');
  if(!button)return;
  const offer=variantMediaOffer();
  button.hidden=!offer;
  button.toggleAttribute('data-individual',!!composerChannelMedia);
  if(offer){
    const label=offer.save?'Speichern & Medien je Kanal':'Medien je Kanal';
    const name=CHANNELS.find(channel=>channel.id===offer.target)?.name;
    if($('#variant-media-label').textContent!==label)$('#variant-media-label').textContent=label;
    button.setAttribute('aria-label',name?label+' · '+name:label);
    button.disabled=offer.blocked||saving||mediaLoading||!!savedAltEdit||composerMissingMedia||workspaceRestoring||workspacePlannerReading;
  }
  if(composerChannelMedia)$('#channel-media-lock').hidden=!!offer;
}

async function editVariantMedia(){
  const offer=variantMediaOffer();
  if(!offer||offer.blocked||saving||mediaLoading||savedAltEdit||composerMissingMedia||deliveryBlocked()||document.hidden)return;
  if(!offer.save)return channelMediaUI.open(offer.target);
  // Persist through the normal guarded draft save. A later interaction can
  // cancel the jump to the picker without discarding the user's draft.
  const controller=new AbortController(),{signal}=controller;
  const cancel=()=>controller.abort();
  for(const name of ['pagehide','popstate','hashchange','pointerdown','keydown','input','wheel','touchstart'])
    window.addEventListener(name,cancel,{capture:true,passive:true,signal});
  document.addEventListener('visibilitychange',cancel,{signal});
  const generation=composerGeneration;
  try{
    await saveForReview('draft',null,{target:offer.target,
      current:()=>!signal.aborted&&!document.hidden&&generation===composerGeneration});
  }finally{cancel();}
}

$('#variant-media').addEventListener('click',editVariantMedia);
$('#composer-form').addEventListener('input',updateVariantMedia);
$('#composer-form').addEventListener('change',updateVariantMedia);

function updateChannelMediaAvailability(){updateVariantMedia();const button=$('#edit-channel-media');if(!button)return;const post=state.posts.find(p=>p.id===editingId);button.hidden=!post||post.status!=='draft'||post.channels.length<2;button.disabled=!channelMediaEligible(channelMediaContext());button.title=button.disabled?'Gespeicherten Entwurf ohne offene Änderungen verwenden.':'';const continuation=$('#continue-composer');if(continuation&&!saving){continuation.disabled=!!composerChannelMedia;if(composerChannelMedia)continuation.checked=false;}}
channelMediaUI=createChannelMediaUI({dialog:$('#channel-media-dialog'),getContext:channelMediaContext,channels:CHANNELS,
 save:async(ui,options)=>{if(saving)throw Error('Speicherung läuft.');saving=true;setComposerBusy(true);try{return await store.changeChannelMedia(ui,options);}finally{saving=false;setComposerBusy(false);}},
 onFailure:()=>{channelMediaFenced=true;updateChannelMediaAvailability();},
 onSaved:(saved,preview,target)=>{
   state=normalizeState(saved);
   render();
   if(composerGeneration!==preview.generation||editingId!==preview.postId||editorSnapshot()!==preview.editor){
     composerSavedRevision=null;
     return notify('Kanalmedien gespeichert. Neuere Eingaben vor dem Neuladen kopieren.');
   }
   const restore=activeTextTarget!=='base'&&target;
   closeComposer();
   openComposer(preview.postId);
   if(restore&&editingId===preview.postId)switchTextTarget(restore);
   notify('Kanalmedien gespeichert.');
 }
});
window.addEventListener('beforeunload',event=>{if(channelMediaUI?.hasUnsavedInput){event.preventDefault();event.returnValue='';}});

// Only the committed new ID becomes the workspace origin. The idea is never edited here.
ideaReuseUI=createIdeaReuse({
  getContext:()=>({state,view,query,ideaTag,navigation:ideaReuseNavigation,busy:!plannerLoaded||localFallback||saving||workspacePlannerReading||workspaceRestoring||mediaLoading||splitPending||store.mutationRequiresReload||!!workspaceUI?.hasUnsavedLocalInput||!!workspaceUI?.controller?.snapshot.pendingWrite||['saving','checking','uncertain','conflict'].includes(workspaceUI?.controller?.snapshot.phase)||(workspaceUI?.controller?.snapshot.open&&workspaceUI?.controller?.snapshot.phase==='closing')||!!document.querySelector('dialog[open]')||typeof store.reuseIdea!=='function'}),
  save:(ui,options)=>store.reuseIdea(ui,options),
  setBusy:value=>{saving=value;for(const button of $$('[data-reuse-idea]')){button.disabled=!ideaReuseUI.available();button.setAttribute('aria-busy',String(value));}},
  onFailure:()=>{if(store.mutationRequiresReload){workspaceUI?.destroy();$('#open-workspaces').disabled=true;}},
  onSaved:(result,{open})=>{state=normalizeState(result.state);render();if(open){view='drafts';query='';postTag='';channel='all';$('#search').value='';render();history.replaceState(null,'','#drafts');openComposer(result.copyId);}},
  notify
});
// The first render precedes controller setup; enable only eligible card actions now.
for(const button of $$('[data-reuse-idea]'))button.disabled=!ideaReuseUI.available();
window.addEventListener('beforeunload',event=>{if(ideaReuseUI?.pending){event.preventDefault();event.returnValue='';}});

archiveDraftsUI=createArchiveDraftsUI({
  dialog:$('#archive-drafts-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,revision:store.plannerRevision}),
  canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&!workspaceUI?.controller.snapshot.pendingWrite&&view==='drafts'&&!document.querySelector('dialog[open]')&&typeof store.previewArchiveDrafts==='function'&&typeof store.archiveDrafts==='function',
  prepare:(ui,options)=>store.previewArchiveDrafts(ui,options),cancel:preview=>store.cancelArchiveDrafts(preview),
  save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.archiveDrafts(ui,preview);}catch(error){if(store.mutationRequiresReload){workspaceUI?.destroy();$('#open-workspaces').disabled=true;}throw error;}finally{saving=false;}},
  onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#content [data-action="archive-drafts"]')||$('#main')
});
window.addEventListener('beforeunload',event=>{if(archiveDraftsUI?.pending){event.preventDefault();event.returnValue='';}});

function seriesReady(){
  return !saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&
    !workspaceUI?.controller.snapshot.pendingWrite&&!store.mutationRequiresReload;
}
async function seriesWrite(source,review,reverse){
  if(!seriesReady()||source!==state||source.revision!==store.plannerRevision)throw Object.assign(Error(),{status:409});
  saving=true;
  try{
    if(!reverse)return normalizeState(await store.scheduleDraftBatch(source,review));
    if(source.revision!==review.revision+1)throw Object.assign(Error(),{status:409});
    const postIds=review.entries.map(entry=>entry.postId);
    const restore=store.previewReturnDrafts(source,{postIds});
    return normalizeState(await store.returnDrafts(source,restore));
  }finally{saving=false}
}
installSeries($('#content'),{
  context(){
    if(!plannerLoaded||localFallback||typeof store.previewDraftSeries!=='function'||!['home','drafts','calendar'].includes(view)||document.querySelector('dialog[open]'))return;
    if(!seriesReady()){
      notify(store.mutationRequiresReload?'Planung neu laden und prüfen.':'Bitte warte, bis die Speicherung abgeschlossen ist.');return;
    }
    const today=dateKey(zonedNow(currentZone()));
    const from=view==='calendar'?dateKey(anchor):today;
    const posts=view==='drafts'?filterPosts(state.posts,{channel,query,tag:postTag,status:'draft'}):state.posts.filter(p=>p.status==='draft');
    posts.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    return {state,posts,today,start:from<today?today:from};
  },
  preview:(source,options)=>store.previewDraftSeries(source,options),
  cancel:preview=>store.cancelDraftSeries(preview),cover,
  commit:(source,review)=>seriesWrite(source,review,false),
  undo:(source,review)=>seriesWrite(source,review,true),
  changed(updated){state=updated;render();queuePanel?.invalidate()},
  edit:id=>openComposer(id),
  calendar(day,one){
    channel='all';query='';postTag='';calendarStatus='all';$('#search').value='';
    anchor=new Date(day+'T12:00');range=one?'day':'week';
    goView('calendar');$('#period-title').focus();
  }
});

draftBatchUI=createDraftBatchUI({
  dialog:$('#draft-batch-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,revision:store.plannerRevision}),
  canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&!workspaceUI?.controller.snapshot.pendingWrite&&(['drafts','calendar','list'].includes(view)||view==='queue'&&queueMode==='plan')&&!document.querySelector('dialog[open]')&&typeof store.previewDraftBatch==='function'&&typeof store.scheduleDraftBatch==='function',
  prepare:(ui,options)=>store.previewDraftBatch(ui,options),
  save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.scheduleDraftBatch(ui,preview);}finally{saving=false;}},
  onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#content [data-action="batch-drafts"], #content [data-action="fill-draft-slots"]')||$('#main')
});

window.addEventListener('beforeunload',e=>{if(draftBatchUI?.pending){e.preventDefault();e.returnValue='';}});

queueSwapUI=createQueueSwapUI({
  dialog:$('#queue-swap-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,queueStatus,zone:currentZone()}),
  canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&!draftBatchUI?.pending&&view==='queue'&&channel!=='all'&&!document.querySelector('dialog[open]:not(#queue-swap-dialog)')&&typeof store.previewQueueSwap==='function'&&typeof store.swapQueue==='function'&&typeof store.cancelQueueSwap==='function',
  prepare:(ui,options)=>store.previewQueueSwap(ui,options),cancel:preview=>store.cancelQueueSwap(preview),
  save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.swapQueue(ui,preview);}finally{saving=false;}},
  onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#queue-status')||$('#main')
});
window.addEventListener('beforeunload',e=>{if(queueSwapUI?.pending){e.preventDefault();e.returnValue='';}});

queueReflowUI=createQueueReflowUI({
  dialog:$('#queue-reflow-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,queueStatus,zone:currentZone()}),
  canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&!draftBatchUI?.pending&&!queuePriorityUI?.pending&&view==='queue'&&channel!=='all'&&!document.querySelector('dialog[open]:not(#queue-reflow-dialog)')&&typeof store.previewQueueReflow==='function'&&typeof store.reflowQueue==='function'&&typeof store.cancelQueueReflow==='function',
  prepare:(ui,options)=>store.previewQueueReflow(ui,options),cancel:preview=>store.cancelQueueReflow(preview),
  save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.reflowQueue(ui,preview);}finally{saving=false;}},
  onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#content [data-action="queue-reflow"]')||$('#queue-status')||$('#main')
});
window.addEventListener('beforeunload',e=>{if(queueReflowUI?.pending){e.preventDefault();e.returnValue='';}});

queuePriorityUI=createQueuePriorityUI({
  dialog:$('#queue-priority-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,queueStatus,zone:currentZone()}),
  canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&!draftBatchUI?.pending&&view==='queue'&&channel!=='all'&&!document.querySelector('dialog[open]:not(#queue-priority-dialog)')&&typeof store.previewQueuePriority==='function'&&typeof store.prioritizeQueue==='function'&&typeof store.cancelQueuePriority==='function',
  prepare:(ui,options)=>store.previewQueuePriority(ui,options),cancel:preview=>store.cancelQueuePriority(preview),
  save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.prioritizeQueue(ui,preview);}finally{saving=false;}},
  onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#queue-status')||$('#main')
});
window.addEventListener('beforeunload',e=>{if(queuePriorityUI?.pending){e.preventDefault();e.returnValue='';}});

returnDraftsUI=createReturnDraftsUI({
  dialog:$('#return-drafts-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,queueStatus,revision:store.plannerRevision}),
  canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&view==='queue'&&!document.querySelector('dialog[open]')&&typeof store.previewReturnDrafts==='function'&&typeof store.returnDrafts==='function',
  prepare:(ui,options)=>store.previewReturnDrafts(ui,options),cancel:preview=>store.cancelReturnDrafts(preview),
  save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.returnDrafts(ui,preview);}finally{saving=false;}},
  onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#content [data-action="return-drafts"]')||$('#queue-status')||$('#main')
});
window.addEventListener('beforeunload',e=>{if(returnDraftsUI?.pending){e.preventDefault();e.returnValue='';}});


draftLabelsUI=createDraftLabelsUI({
 dialog:$('#draft-labels-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,revision:store.plannerRevision}),
 canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&view==='drafts'&&!document.querySelector('dialog[open]')&&typeof store.previewDraftLabels==='function',
 prepare:(ui,options)=>store.previewDraftLabels(ui,options),cancel:preview=>store.cancelDraftLabels(preview),
 save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.applyDraftLabels(ui,preview);}finally{saving=false;}},
 onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#content [data-action="label-drafts"]')||$('#main')
});
window.addEventListener('beforeunload',e=>{if(draftLabelsUI?.pending){e.preventDefault();e.returnValue='';}});

draftReplaceUI=createDraftReplaceUI({
 dialog:$('#draft-replace-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,revision:store.plannerRevision}),
 canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&view==='drafts'&&!document.querySelector('dialog[open]')&&typeof store.previewDraftReplace==='function',
 prepare:(ui,options)=>store.previewDraftReplace(ui,options),cancel:preview=>store.cancelDraftReplace(preview),
 save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.applyDraftReplace(ui,preview);}finally{saving=false;}},
 onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#content [data-action="replace-drafts"]')||$('#main')
});
window.addEventListener('beforeunload',e=>{if(draftReplaceUI?.pending){e.preventDefault();e.returnValue='';}});

// Capture only the explicitly visible period and current filters; opening selects nothing.
dateShiftUI=createDateShiftUI({
  dialog:$('#date-shift-dialog'),getState:()=>state,getContext:()=>({view,channel,query,postTag,calendarStatus,range,anchor:dateKey(anchor),zone:currentZone()}),
  canOpen:()=>plannerLoaded&&!localFallback&&!saving&&!workspacePlannerReading&&!workspaceRestoring&&!mediaLoading&&!splitPending&&['calendar','list'].includes(view)&&!document.querySelector('dialog[open]:not(#date-shift-dialog)')&&typeof store.previewDateShift==='function'&&typeof store.shiftDates==='function'&&typeof store.cancelDateShift==='function',
  prepare:(ui,options)=>store.previewDateShift(ui,options),cancel:preview=>store.cancelDateShift(preview),
  save:async(ui,preview)=>{if(saving)throw Error('Speicherung läuft.');saving=true;try{return await store.shiftDates(ui,preview);}finally{saving=false;}},
  onSaved:saved=>{state=normalizeState(saved);render();queuePanel?.invalidate();},fallbackFocus:()=>$('#content [data-action="date-shift"]')||$('#main')
});
window.addEventListener('beforeunload',e=>{if(dateShiftUI?.pending){e.preventDefault();e.returnValue='';}});

if(studioDraftLink&&plannerLoaded&&!document.querySelector('dialog[open]')){
  const draft=state.posts.find(post=>post.id===studioDraftLink&&post.status==='draft');
  if(draft){
    ($('#content [data-post-id="'+draft.id+'"]')||$('#page-title')).focus();
    openComposer(draft.id);
  }else notify(studioDraftLink.startsWith('review-')?'Der Entwurf ist nicht mehr verfügbar.':'Der Studio-Entwurf ist nicht mehr verfügbar.');
}

if(plannerLoaded && !localFallback && !document.querySelector('dialog[open]')){
  try{
    const post=aiPost;
    if(post){
      const media=post.id&&store.galleryImages.find(item=>item.id===post.id);
      if(post.id&&!media)throw Error('Bild bitte in der Mediathek prüfen.');
      openComposer();
      if(post.brandId)void composerBrands.refresh(post.brandId);
      applyCaption(post.text);
      if(media)await openSavedImages([media]);
    }
  }catch(error){notify(error.message);}
}
