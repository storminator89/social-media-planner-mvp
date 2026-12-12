import {actionIcon,channelIconName} from './takt-icons.js';
import {META_TEXT_LIMITS} from './data-client/planner-targets.mjs';
import {imageOnlyPlanningAllowed} from './image-only-planning.js';
import {channelTextChecks,effectiveText} from './variants.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=value=>value.toLocaleString('de-DE');

// Read-only projection of the same effective text and code-point limits used
// by the existing editor. This is not a save or publishing readiness check.
export function channelTextReview(post,definitions){
  const items=channelTextChecks(post,definitions).map(check=>{
    const text=effectiveText(post,check.channelId)||'';
    const excess=check.overLimit?check.count-check.limit:0;
    const bodyOptional=check.empty&&!check.overLimit&&imageOnlyPlanningAllowed(post,check.channelId);
    const titleOnly=bodyOptional&&check.channelId==='reddit';
    const mediaReason=titleOnly?'Nur Titel':check.channelId==='tiktok'?'Video ohne Beitragstext':check.channelId==='youtube'?'Video ohne Beschreibung':
      check.channelId==='mastodon'?'Bildbeitrag · nur Planung':'Bildbeitrag ohne Text';
    const reason=bodyOptional?mediaReason:check.unknown?'Kanal nicht erkannt':excess?`${number(excess)} Zeichen zu lang`:check.empty?'Text fehlt':'Textlänge passt';
    return {...check,valid:check.valid||bodyOptional,imageOnly:bodyOptional&&!titleOnly,titleOnly,text,
      source:titleOnly?'Titel':check.custom?'Eigener Text':'Basistext',reason};
  });
  const problems=items.filter(item=>!item.valid);
  return {items,problemCount:problems.length,summary:!items.length?'Keine Kanäle ausgewählt.':problems.length?problems.map(item=>`${item.name}: ${item.reason}`).join(' · '):items.find(item=>item.imageOnly||item.titleOnly)?.reason??'Keine leeren oder zu langen Kanaltexte.'};
}

export function renderChannelTextReview(post,definitions){
  const review=channelTextReview(post,definitions);
  const manual=review.items.find(item=>item.channelId==='facebook'&&item.valid&&item.count>META_TEXT_LIMITS.facebook);
  const warning=review.problemCount&&review.items.some(item=>!item.empty||item.custom)?review.summary:
    manual?`Facebook · Für den Direktversand auf ${number(META_TEXT_LIMITS.facebook)} Zeichen kürzen.`:'';
  const items=review.items.map(item=>{
    const name=esc(item.name);
    const text=item.titleOnly?post.title.trim():item.empty?'Kein sichtbarer Text.':item.text;
    const count=item.unknown?'':number(item.count)+' / '+number(item.limit);
    const reason=item.reason==='Textlänge passt'?
      `<span class="sr-only">${esc(item.reason)}</span>${actionIcon('check-circle')}`:
      esc(item.reason)+(count?' · ':'');
    return `<section class="channel-review-card ${item.valid?'valid':'warning'}" aria-label="${name}: Textprüfung">
      <div class="channel-review-heading"><h3>${actionIcon(channelIconName(item.channelId))}${name}</h3><span>${esc(item.source)}</span>
        <p class="channel-review-result">${reason}${count}</p>
      </div>
      <details class="review-copy"><summary aria-label="${name}-Text anzeigen oder einklappen">${actionIcon('chevron-down')}<span>${esc(text.slice(0,120))}</span></summary>
        <div class="channel-review-text" tabindex="0" role="region" aria-label="${name}: ${esc(item.source)}">${esc(text)}</div>
      </details>
      ${item.unknown?'':`<button type="button" class="button subtle channel-check" data-text-target="${esc(item.channelId)}" aria-label="${name}-Text bearbeiten">${actionIcon('edit')}Bearbeiten</button>`}
    </section>`;
  }).join('');
  return {warning,items:items||'<p class="channel-review-empty">Wähle oben mindestens einen Kanal aus.</p>'};
}
