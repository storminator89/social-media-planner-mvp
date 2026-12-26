import {withoutBrand,evidenceLabel} from './ai-brands.js';
import {showModels, modelHeader} from './ai-model.js';
const modes = {
  caption: {label:'Thema oder Vorgabe', placeholder:'Worum geht der Beitrag?', prompt:'Schreibe einen passenden Beitragstext.', apply:'Text übernehmen'},
  improve: {label:'Änderungswunsch', placeholder:'Zum Beispiel kürzer und persönlicher', prompt:'Überarbeite den Beitragstext. Behalte die Fakten bei.', apply:'Text ersetzen'},
  hashtags: {label:'Schwerpunkt', placeholder:'Zum Beispiel Fotografie', prompt:'Schlage passende Hashtags zum Beitrag vor.', apply:'Hashtags anhängen'},
  first_comment: {label:'Ziel des Kommentars', placeholder:'Zum Beispiel eine Frage an die Community', prompt:'Schreibe einen ersten Kommentar zu meinem Beitrag.'},
  reply: {label:'Kommentar', placeholder:'Auf welchen Kommentar möchtest du antworten?'}
};

const staleMessage = 'Der Beitrag hat sich geändert. Öffne die Texthilfe erneut.';
const maxPostText = 20000;

function matches(expected, current) {
  return current && expected.generation === current.generation && expected.target === current.target &&
    expected.source === current.source && expected.channels.join(',') === current.channels.join(',');
}

export function installComposerAI({dialog, launcher, composer, getContext, onApply, fetcher = (...args) => fetch(...args)}) {
  const form = dialog.querySelector('form');
  const kind = form.querySelector('#composer-ai-kind');
  const prompt = form.querySelector('#composer-ai-prompt');
  const result = form.querySelector('#composer-ai-result');
  const label = form.querySelector('[for="composer-ai-prompt"]');
  const destination = form.querySelector('[data-ai-destination]');
  const progress = form.querySelector('[data-ai-status]');
  const preview = form.querySelector('[data-ai-preview]');
  const actions = form.querySelector('[data-ai-actions]');
  const apply = form.querySelector('[data-ai-apply]');
  const copy = form.querySelector('[data-ai-copy]');
  const generate = form.querySelector('[type=submit]');
  const model = form.querySelector('#composer-model');
  let session = null;

  function clearResult() {
    result.value = '';
    preview.hidden = actions.hidden = true;
  }

  function updatePrompt() {
    const mode = modes[kind.value];
    label.textContent = mode.label;
    prompt.placeholder = mode.placeholder;
    apply.hidden = !mode.apply;
    apply.querySelector('span:last-child').textContent = mode.apply ?? '';
  }

  function updateButtons() {
    if (!session) return;
    const hasResult = result.value.trim().length > 0;
    const current = matches(session.context, getContext());
    generate.disabled = !session.enabled || !!session.request || !current;
    apply.disabled = copy.disabled = !hasResult || !current;
  }

  function stopRequest() {
    const pending = session?.request;
    if (!pending) return;
    session.request = null;
    pending.abort();
    generate.removeAttribute('aria-busy');
  }

  function close(focus = launcher) {
    if (!session) return;
    stopRequest();
    session.status.abort();
    session = null;
    prompt.value = progress.textContent = destination.textContent = '';
    clearResult();
    if (dialog.open) dialog.close();
    if (composer.open && focus?.isConnected && !focus.disabled) focus.focus({preventScroll:true});
  }

  async function checkStatus(opened) {
    try {
      const response = await fetcher('/api/ai/status', {credentials:'same-origin',cache:'no-store',signal:opened.status.signal});
      if (!response.ok) throw Error();
      const readiness = await response.json();
      if (opened !== session) return;
      opened.enabled = readiness?.enabled === true;
      if(model)showModels(model,readiness,'text');
      progress.textContent = opened.enabled ? '' : 'KI ist für diesen Arbeitsbereich noch nicht eingerichtet.';
    } catch {
      if (opened === session) progress.textContent = 'Der KI-Dienst ist derzeit nicht erreichbar.';
    }
    if (opened === session) {
      const setup=form.querySelector('[data-ai-settings]');
      if(setup)setup.hidden=opened.enabled;
      updateButtons();
    }
  }

  function open() {
    const context = getContext();
    if (session || dialog.open || !context) return;
    session = {context,enabled:false,status:new AbortController(),request:null};
    kind.value = context.source.trim() ? 'improve' : 'caption';
    destination.textContent = [context.label,context.brands?.id?context.brands.name:''].filter(Boolean).join(' · ');
    progress.textContent = 'KI-Dienst wird geprüft …';
    updatePrompt();
    updateButtons();
    dialog.showModal();
    kind.focus();
    void checkStatus(session);
  }

  async function submit(event) {
    event.preventDefault();
    const opened = session;
    if (!opened?.enabled || opened.request) return;
    if (!matches(opened.context,getContext())) {
      progress.textContent = staleMessage;
      updateButtons();
      return;
    }
    const {source,channels} = opened.context;
    const value = prompt.value.trim();
    if (!value && (kind.value === 'reply' || !source.trim())) {
      progress.textContent = kind.value === 'reply' ? 'Gib den Kommentar ein.' : 'Gib ein Thema für den Vorschlag ein.';
      prompt.focus();
      return;
    }
    clearResult();
    const request = new AbortController();
    opened.request = request;
    generate.setAttribute('aria-busy','true');
    progress.textContent = 'Vorschlag wird erstellt …';
    updateButtons();
    try {
      const response = await fetcher('/api/ai/generate',{
        method:'POST',credentials:'same-origin',cache:'no-store',signal:request.signal,
        headers:{...(opened.context.brands?.headers()??withoutBrand()),...modelHeader(model),'Content-Type':'application/json','X-Planner-Request':'1'},
        body:JSON.stringify({kind:kind.value,prompt:value || modes[kind.value].prompt,source,channels})
      });
      const data = await response.json().catch(()=>null);
      if (opened !== session || request !== opened.request) return;
      if (!matches(opened.context,getContext())) {
        progress.textContent = staleMessage;
        return;
      }
      if (!response.ok) throw Error(data?.error?.message || 'Der KI-Vorschlag konnte nicht erstellt werden.');
      const text = data?.result?.text;
      if (typeof text !== 'string' || !text.trim() || text.length > 4000) {
        throw Error('Der KI-Dienst hat keinen gültigen Text geliefert.');
      }
      result.value = text;
      preview.hidden = actions.hidden = false;
      progress.textContent = evidenceLabel(data.evidence) || 'Vorschlag bereit.';
      result.focus();
    } catch (error) {
      if (opened === session && request === opened.request) {
        progress.textContent = error instanceof TypeError ? 'Der KI-Dienst ist derzeit nicht erreichbar.' : error.message;
      }
    } finally {
      if (opened === session && request === opened.request) {
        opened.request = null;
        generate.removeAttribute('aria-busy');
        updateButtons();
      }
    }
  }

  for (const control of [kind,prompt]) control.addEventListener('input',()=>{
    stopRequest();
    clearResult();
    updatePrompt();
    if (session?.enabled) progress.textContent = '';
    updateButtons();
  });
  result.addEventListener('input',updateButtons);
  apply.addEventListener('click',()=>{
    if (!session || apply.hidden || !result.value.trim()) return;
    if (!matches(session.context,getContext())) {
      progress.textContent = staleMessage;
      updateButtons();
      return;
    }
    const previous = session.context.source;
    const text = kind.value === 'hashtags' && previous.trim() ? previous + '\n\n' + result.value.trim() : result.value;
    if (text.length > maxPostText) {
      progress.textContent = 'Der Beitrag überschreitet das Textlimit. Kürze den Vorschlag.';
      return;
    }
    try {
      onApply(text);
      close(composer.querySelector('#post-text'));
    } catch (error) {
      progress.textContent = error.message || 'Der Vorschlag konnte nicht übernommen werden.';
    }
  });
  copy.addEventListener('click',async ()=>{
    const opened = session, text = result.value;
    if (!opened || !text.trim() || !matches(opened.context,getContext())) return;
    const current = () => session === opened && !preview.hidden && result.value === text;
    try {
      await navigator.clipboard.writeText(text);
      if (current()) progress.textContent = 'Vorschlag kopiert.';
    } catch {
      if (!current()) return;
      result.focus();
      result.select();
      progress.textContent = 'Vorschlag ausgewählt. Kopiere ihn mit dem Tastaturkürzel.';
    }
  });
  dialog.ownerDocument?.addEventListener('takt-ai-changed',()=>{if(session)void checkStatus(session)});
  launcher.addEventListener('click',open);
  form.addEventListener('submit',submit);
  form.querySelector('[data-ai-close]').addEventListener('click',()=>close());
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{if (!dialog.open) close();});
  composer.addEventListener('close',()=>{if (!composer.open) close(null);});
}
