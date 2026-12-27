import {facebookTextKey, META_TEXT_LIMITS} from './data-client/planner-targets.mjs';
import {PUBLISHING, RECEIPT_ID, string, request, invalid} from './meta-api.js';

export function createFacebookEdit({ui, getReceiptId, isPending, updatePreview}) {
  let livePost = null,
    updating = false,
    compared = null;
  const dialog = ui['change-dialog'],
    input = ui['change-text'],
    save = ui['change-send'];
  const validLive = (post, id, remoteId) =>
    post?.id === id &&
    post.remoteId === remoteId &&
    string(post.version, RECEIPT_ID) &&
    typeof post.text === 'string';
  // A refresh may replace the post even when the receipt ID is unchanged.
  const isCurrent = source => Boolean(source && source === livePost && source.id === getReceiptId());
  input.oninput = () => {
    const count = [...input.value].length;
    ui['change-count'].textContent = count + ' / ' + META_TEXT_LIMITS.facebook;
    save.disabled =
      updating ||
      !ui['change-check'].hidden ||
      !livePost ||
      !input.value.trim() ||
      facebookTextKey(input.value) === facebookTextKey(livePost.text) ||
      count > META_TEXT_LIMITS.facebook;
  };
  ui.change.onclick = () => {
    if (updating || isPending() || !isCurrent(livePost)) return;
    compared = null;
    ui['change-diff'].hidden = ui['change-check'].hidden = true;
    input.value = livePost.text;
    ui['change-page'].textContent = ui['published-name'].textContent;
    ui['change-note'].textContent = '';
    input.oninput();
    dialog.showModal();
    input.focus();
  };
  dialog.addEventListener('cancel', e => {
    if (updating) e.preventDefault();
  });
  ui['change-close'].onclick = () => {
    if (!updating) dialog.close();
  };
  function lockEdit(locked) {
    updating =
      input.disabled =
      ui['change-check'].disabled =
      ui['change-close'].disabled =
      ui['change-keep'].disabled =
        locked;
    input.oninput();
  }
  function displayLive(post) {
    livePost = post;
    ui['published-text'].textContent = post.text;
    updatePreview(post);
  }
  async function checkEdit() {
    const source = livePost;
    if (!isCurrent(source)) return;
    const {id, remoteId} = source;
    ui['change-diff'].hidden = true;
    ui['change-check'].hidden = false;
    ui['change-note'].textContent = 'Facebook-Text wird geprüft …';
    compared = null;
    try {
      const current = await request(PUBLISHING + 'current?id=' + id);
      if (!isCurrent(source)) return;
      if (!validLive(current, id, remoteId)) throw invalid();
      if (facebookTextKey(current.text) === facebookTextKey(input.value)) {
        displayLive(current);
        ui['live-status'].textContent = 'Dein Text ist auf Facebook sichtbar.';
        dialog.close();
        return;
      }
      compared = current;
      ui['change-note'].textContent = 'Der Facebook-Text weicht ab. Dein Entwurf steht weiterhin oben.';
      ui['change-current'].textContent = current.text;
      ui['change-diff'].hidden = false;
    } catch {
      if (!isCurrent(source)) return;
      ui['change-note'].textContent =
        'Facebook ist gerade nicht lesbar. Dein Entwurf bleibt in diesem Fenster erhalten.';
    }
  }
  ui['change-check'].onclick = async () => {
    if (updating || !livePost) return;
    lockEdit(true);
    try {
      await checkEdit();
    } finally {
      lockEdit(false);
    }
  };
  ui['change-keep'].onclick = () => {
    if (!compared || compared.id !== getReceiptId() || updating) return;
    displayLive(compared);
    compared = null;
    ui['change-check'].hidden = ui['change-diff'].hidden = true;
    ui['change-note'].textContent =
      'Beim Speichern wird der angezeigte Facebook-Text durch deinen Entwurf ersetzt.';
    input.oninput();
    input.focus();
  };
  save.onclick = async () => {
    const source = livePost;
    if (!isCurrent(source) || updating || save.disabled || !dialog.open) return;
    const {id, remoteId, version} = source;
    lockEdit(true);
    ui['change-note'].textContent = 'Facebook wird aktualisiert …';
    try {
      const updated = await request(PUBLISHING + 'update', {id, version, text: input.value, confirm: true});
      if (!isCurrent(source)) return;
      if (!validLive(updated, id, remoteId) || facebookTextKey(updated.text) !== facebookTextKey(input.value))
        throw invalid();
      displayLive(updated);
      ui['live-status'].textContent = 'Auf Facebook aktualisiert.';
      dialog.close();
    } catch (error) {
      if (!isCurrent(source)) return;
      if (error.status < 500 && error.code && error.code !== 'FACEBOOK_EDIT_CONFLICT')
        ui['change-note'].textContent = error.message;
      else await checkEdit();
    } finally {
      lockEdit(false);
    }
  };

  return {
    clear() {
      livePost = compared = null;
      if (dialog.open) dialog.close();
      ui['change-check'].hidden = ui['change-diff'].hidden = true;
      ui.change.hidden = true;
      ui['live-status'].textContent = '';
    },
    show(post, id, remoteId) {
      if (!validLive(post, id, remoteId)) throw invalid();
      livePost = post;
      ui.change.hidden = false;
      ui['published-text'].textContent = post.text;
      ui['live-status'].textContent = '';
    }
  };
}
