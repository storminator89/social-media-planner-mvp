import {postHandoff,nativePublicationHandoff,openXComposer} from './editorial-handoff.js';
import {publicationRecords,publicationRecordHref,publicationVariantKey} from './publication-journal.js';
import {displayTitle} from './model.js';
import {actionIcon,channelIconName} from './takt-icons.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const states = {
  scheduled:{label:'Versand geplant',icon:'calendar',rank:4},
  processing:{label:'In Verarbeitung',icon:'clock',rank:4},
  unconfirmed:{label:'Ausgang offen',icon:'eye',rank:4},
  published:{label:'Veröffentlicht',icon:'circle-check',rank:3},
  blocked:{label:'Versand blockiert',icon:'alert',rank:2},
  rejected:{label:'Versand abgelehnt',icon:'alert',rank:2},
  expired:{label:'Versand abgelaufen',icon:'clock',rank:2},
  cancelled:{label:'Versand storniert',icon:'x',rank:2},
};

function earlierPublication(row) {
  return row.state === 'published' && row.sourceMatches === false;
}

function deliveryRank(row) {
  return earlierPublication(row) ? 1 : states[row.state].rank;
}

function latestDeliveries(journal) {
  const records = new Map();
  for (const row of publicationRecords(journal)) {
    if (!row.postId || !row.channelId || !Object.hasOwn(states,row.state)) continue;
    const key = publicationVariantKey(row.postId,row.channelId);
    const previous = records.get(key);
    const rank = deliveryRank(row);
    const time = row.recordedAt ?? row.scheduledAt ?? '';
    if (!previous || rank > previous.rank || rank === previous.rank && time > previous.time) {
      records.set(key,{row,rank,time});
    }
  }
  return records;
}

// Re-read the selected variant on activation. A stale button can't transfer a newer draft.
export function openQueuedX(state,button) {
  const {queueX,queueDeliveryChannel,revision} = button?.dataset ?? {};
  if (!queueX || !queueDeliveryChannel || String(state.revision) !== revision) return false;
  const post = state.posts.find(item => item.id === queueX);
  const [choice] = postHandoff(post,state.channels,state.revision,{channelId:queueDeliveryChannel});
  if (!choice?.xQuick || choice.id !== queueDeliveryChannel) return false;
  return openXComposer(button.ownerDocument,choice);
}

export function queueDeliveryRenderer(state,{channel = 'all',hosted = false,youtubeEnabled = hosted,journal,getStoredMediaSize} = {}) {
  const records = latestDeliveries(journal);
  const options = {channelId:channel,metaEnabled:hosted,blueskyEnabled:hosted,mastodonEnabled:hosted,
    youtubeEnabled:hosted && youtubeEnabled,readyProviders:hosted ? journal?.readyProviders : [],getStoredMediaSize};
  return post => {
    if (post.planningStatus?.kind === 'review') return '';
    const title = post.title?.trim() || displayTitle(post);
    return postHandoff(post,state.channels,state.revision,options).map(choice => {
      const current = records.get(publicationVariantKey(post.id,choice.id))?.row;
      const earlier = current && earlierPublication(current);
      // Closed attempts remain in the journal. Keep the variant available for a new explicit review.
      const closed = current?.source === 'social' && ['cancelled','expired','rejected','blocked'].includes(current.state);
      const result = current && !earlier && !closed ? states[current.state] : null;
      const native = nativePublicationHandoff(choice);
      const href = result ? publicationRecordHref(current) : native?.href;
      const xQuick = !result && choice.xQuick;
      const prepare = xQuick ? 'Text in X öffnen' : choice.youtubeHref ? 'Upload prüfen' : native ? 'Versand prüfen' : 'Übergabe';
      const label = current?.source === 'manual' ? 'Manuell bestätigt' : result?.label ?? prepare;
      const reason = closed ? states[current.state].label : null;
      const board = result && current.provider === 'pinterest' ? current.boardName : null;
      const accessibleLabel = [title,choice.name,label,board,earlier ? 'Frühere Fassung veröffentlicht' : reason].filter(Boolean).join(' · ');
      const style = result ? ` queue-delivery-${current.state}` : '';
      const attributes = `class="queue-delivery-action${style}" data-queue-delivery-channel="${esc(choice.id)}" aria-label="${esc(accessibleLabel)}"`;
      const note = earlier ? 'Frühere Fassung · ' + label : reason ? reason + ' · ' + label : board ? label + ' · ' + board : label;
      const icon = result?.icon ?? (xQuick ? 'link' : native ? 'send' : 'chevron-right');
      const content = `${actionIcon(channelIconName(choice.provider))}<span><strong>${esc(choice.name)}</strong><small>${esc(note)}</small></span>${actionIcon(icon)}`;
      if(!href && !xQuick)return `<button type="button" ${attributes} data-queue-handoff="${esc(post.id)}">${content}</button>`;
      const link = xQuick
        ? `<button type="button" ${attributes} data-queue-x="${esc(post.id)}" data-revision="${state.revision}">${content}</button>`
        : `<a ${attributes} href="${esc(href)}"${!result && choice.youtubeHref ? ' data-youtube-planner' : ''}>${content}</a>`;
      if(result)return link;
      const manualLabel = `${title} · ${choice.name} · Manuelle Übergabe`;
      return `<span class="queue-delivery-pair">${link}<button type="button" class="queue-delivery-manual" data-queue-handoff="${esc(post.id)}" data-queue-delivery-channel="${esc(choice.id)}" data-queue-manual aria-label="${esc(manualLabel)}" title="Manuelle Übergabe">${actionIcon('copy')}</button></span>`;
    }).join('');
  };
}
