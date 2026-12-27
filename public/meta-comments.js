import {PLATFORM, request, invalid} from './meta-api.js';

export function createPublishedComments({ui, documentTarget, browser}) {
  let active;
  const list = ui['comments-list'],
    note = ui['comments-note'],
    more = ui['comments-more'],
    next = ui['comments-next'];
  function addReply(item, comment, provider, postId, after, signal) {
    const make = tag => documentTarget.createElement(tag);
    const open = make('button'),
      form = make('form'),
      field = make('textarea'),
      send = make('button'),
      status = make('p');
    open.type = 'button';
    open.className = 'button quiet';
    open.textContent = 'Antworten';
    form.hidden = true;
    field.required = true;
    field.maxLength = 2000;
    field.placeholder = 'Deine Antwort';
    field.setAttribute('aria-label', 'Antwort auf den Kommentar von ' + (comment.author || PLATFORM[provider]));
    send.type = 'submit';
    send.className = 'button primary';
    send.textContent = 'Antwort veröffentlichen';
    send.disabled = true;
    status.setAttribute('role', 'status');
    form.append(field, send);
    item.append(open, form, status);
    open.onclick = () => {
      form.hidden = !form.hidden;
      open.textContent = form.hidden ? 'Antworten' : 'Abbrechen';
      if (!form.hidden) field.focus();
    };
    field.oninput = () => {
      send.disabled = signal.aborted || field.disabled || !field.value.trim();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (signal.aborted || field.disabled || send.disabled || !field.value.trim()) return;
      open.disabled = field.disabled = send.disabled = true;
      status.textContent = 'Wird gesendet …';
      try {
        const result = await request('/api/providers/meta/comments/reply', {
          postId,
          commentId: comment.id,
          text: field.value.trim(),
          provider,
          receipt: true,
          after: after || null
        });
        if (signal.aborted) return;
        if (result?.state !== 'published') throw invalid();
        open.hidden = form.hidden = true;
        status.textContent = 'Veröffentlicht · ' + field.value.trim();
      } catch (error) {
        if (signal.aborted) return;
        if (error.code && error.status < 500) {
          open.disabled = field.disabled = send.disabled = false;
          status.textContent = error.message;
        } else status.textContent = 'Versand unklar. Prüfe den Verlauf vor einem erneuten Versuch.';
      }
    };
  }
  let updateComments;
  browser.addEventListener('takt-comments', event => updateComments?.(event.detail));

  return function showComments({provider, remoteId, href, reel}) {
    active?.abort();
    updateComments = null;
    list.replaceChildren();
    more.hidden = next.hidden = true;
    next.onclick = null;
    more.removeAttribute('href');
    ui.comments.hidden = !remoteId || reel;
    if (!remoteId || reel) return;
    ui.comments.querySelector('[data-comment-alerts]').hidden = !href;
    ui.inbox.href = '/comments.html?provider=' + provider;
    if (href) more.href = href;
    active = new AbortController();
    const {signal} = active;
    const seen = new Set();
    async function comments(after) {
      if (signal.aborted) return;
      next.disabled = true;
      more.hidden = true;
      note.textContent = 'Kommentare werden geladen …';
      try {
        const params = new URLSearchParams({provider, postId: remoteId});
        if (after) params.set('after', after);
        const result = await request('/api/providers/meta/comments/post?' + params, undefined, {signal});
        if (signal.aborted) return;
        if (!Array.isArray(result?.comments) || result.comments.length > 12) throw invalid();
        for (const comment of result.comments) {
          if (comment.id && seen.has(comment.id)) continue;
          seen.add(comment.id);
          const item = documentTarget.createElement('li');
          const author = documentTarget.createElement('strong');
          author.textContent = comment.author || PLATFORM[provider] + '-Nutzer';
          item.append(author);
          if (comment.time && Number.isFinite(Date.parse(comment.time))) {
            const time = documentTarget.createElement('time');
            time.dateTime = comment.time;
            time.textContent = new Date(comment.time).toLocaleString('de-DE', {
              dateStyle: 'short',
              timeStyle: 'short'
            });
            item.append(time);
          }
          const body = documentTarget.createElement('p');
          body.textContent = comment.text || 'Anhang auf ' + PLATFORM[provider] + ' ansehen';
          item.append(body);
          if (result.canPublish && comment.id && comment.canReply)
            addReply(item, comment, provider, remoteId, after, signal);
          else if (result.canPublish && comment.canReply === false) {
            const denied = documentTarget.createElement('small');
            denied.textContent = 'Meta erlaubt hier keine Antwort. Prüfe die Kommentarrechte der Seite.';
            item.append(denied);
          }
          list.append(item);
        }
        note.textContent = list.children.length ? '' : 'Noch keine Kommentare.';
        next.hidden = !result.hasMore || !result.after;
        next.onclick = next.hidden ? null : () => void comments(result.after);
        more.hidden = !href || !result.hasMore || !next.hidden;
      } catch (error) {
        if (signal.aborted) return;
        note.textContent = error.code ? error.message : 'Kommentare konnten nicht geladen werden.';
        more.hidden = !href;
      } finally {
        if (!signal.aborted) next.disabled = false;
      }
    }
    updateComments = ids => {
      if (
        !href ||
        (ids && !ids.includes(remoteId)) ||
        next.disabled ||
        list.querySelector('form:not([hidden]),textarea:disabled')
      )
        return;
      seen.clear();
      list.replaceChildren();
      void comments();
    };
    void comments();
  };
}
