import {POST_TEMPLATES, renderPostTemplate} from './post-templates.js';
import {createLocalPostTemplateStore, POST_TEMPLATE_LIMITS} from './post-template-store.js';
import {createActionIcon} from './takt-icons.js';

const personalKey = id => 'local:' + id;

export function createPostTemplatePicker({canOpen, onChoose, onClose, enableCustom = false, store}) {
  const personalStore = enableCustom ? store ?? createLocalPostTemplateStore() : null;
  let dialog, origin, select, destination, body, form, confirm, fields, preview, status, apply, cancel, cancelLabel, actions;
  let titleInput, textInput, editHeading, deleteLabel, save, remove, add, capture, edit, up, down, askDelete;
  let opened = false, drafts = new Map(), activeId = null, personal = [], storageReady = false;
  let mode = 'picker', editingId = null, trigger = null, pending = false, session = 0;

  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (text, icon, action, className = 'button subtle', type = 'button') => {
    const node = el('button');
    node.append(createActionIcon(icon), el('span', text));
    node.type = type;
    node.className = className;
    if (action) node.addEventListener('click', action);
    return node;
  };
  const allowed = () => {
    try { return !!canOpen(); }
    catch { return false; }
  };
  const values = () => [...fields.querySelectorAll('textarea')].map(input => input.value);
  const ownSelected = () => personal.find(row => personalKey(row.id) === select.value);

  function currentText(options) {
    return ownSelected()?.text ?? renderPostTemplate(select.value, values(), options);
  }

  function update() {
    status.textContent = '';
    try {
      preview.textContent = currentText({preview: true});
      currentText();
      apply.disabled = pending;
    } catch { apply.disabled = true; }
  }

  function refreshControls() {
    const picker = mode === 'picker';
    body.hidden = !picker;
    apply.hidden = !picker;
    select.disabled = !picker || pending;
    cancelLabel.textContent = picker ? 'Abbrechen' : 'Zurück';

    if (!personalStore) return;
    form.hidden = mode !== 'edit';
    confirm.hidden = mode !== 'delete';
    const selected = ownSelected(), index = personal.indexOf(selected);
    actions.hidden = !storageReady;
    add.disabled = pending || personal.length >= POST_TEMPLATE_LIMITS.count;
    capture.disabled = add.disabled || !origin?.value?.trim();
    for (const control of [edit, up, down, askDelete]) control.hidden = !selected;
    edit.disabled = askDelete.disabled = pending;
    up.disabled = pending || index <= 0;
    down.disabled = pending || index >= personal.length - 1;
    titleInput.disabled = textInput.disabled = save.disabled = remove.disabled = pending;
  }

  function choose({remember = true} = {}) {
    if (remember && activeId && POST_TEMPLATES.some(row => row.id === activeId)) drafts.set(activeId, values());
    activeId = select.value;
    fields.replaceChildren();
    const template = POST_TEMPLATES.find(row => row.id === activeId);
    for (const [index, name] of (template?.fields ?? []).entries()) {
      const label = el('label', name), input = el('textarea');
      input.id = `template-field-${index}`;
      input.rows = 2;
      input.maxLength = 4000;
      input.value = drafts.get(activeId)?.[index] || '';
      label.htmlFor = input.id;
      input.addEventListener('input', update);
      fields.append(label, input);
    }
    refreshControls();
    update();
  }

  function renderOptions(preferred = POST_TEMPLATES[0].id) {
    const group = (name, rows) => {
      const options = el('optgroup');
      options.label = name;
      for (const [value, title] of rows) {
        const option = el('option', title);
        option.value = value;
        options.append(option);
      }
      return options;
    };
    select.replaceChildren(group('Beitragsformate', POST_TEMPLATES.map(row => [row.id, row.title])));
    if (personal.length) select.append(group('Eigene Vorlagen', personal.map(row => [personalKey(row.id), row.title])));
    select.value = preferred;
    if (!select.value) select.value = POST_TEMPLATES[0].id;
  }

  function showEditor(opener, row = null, fromPost = false) {
    if (!opened || pending || !storageReady || !allowed()) return;
    mode = 'edit';
    trigger = opener;
    editingId = row?.id ?? null;
    editHeading.textContent = row ? 'Vorlage bearbeiten' : 'Eigene Vorlage erstellen';
    titleInput.value = row?.title ?? '';
    textInput.value = row?.text ?? (fromPost ? origin.value : '');
    status.textContent = '';
    refreshControls();
    titleInput.focus();
  }

  function showDelete() {
    const selected = ownSelected();
    if (!opened || pending || !selected || !storageReady || !allowed()) return;
    mode = 'delete';
    trigger = askDelete;
    editingId = selected.id;
    deleteLabel.textContent = `„${selected.title}“ aus den eigenen Vorlagen löschen?`;
    status.textContent = '';
    refreshControls();
    cancel.focus();
  }

  function back() {
    if (mode === 'picker') { close(); return; }
    if (pending) return;
    mode = 'picker';
    editingId = null;
    status.textContent = '';
    refreshControls();
    (trigger ?? select).focus();
    trigger = null;
  }

  async function changePersonal(operation, preferred, message, focus = null) {
    if (!opened || pending || !allowed() || !storageReady) return;
    const currentSession = session;
    pending = true;
    apply.disabled = true;
    refreshControls();
    status.textContent = '';
    let updated = false;
    try {
      const next = await operation();
      if (currentSession !== session) return;
      personal = next;
      mode = 'picker';
      editingId = null;
      trigger = null;
      renderOptions(preferred(next));
      choose();
      status.textContent = message;
      updated = true;
    } catch (error) {
      if (currentSession === session) status.textContent = error.message || 'Vorlage konnte nicht geändert werden.';
    } finally {
      if (currentSession === session) {
        pending = false;
        refreshControls();
        if (mode === 'picker') {
          try { currentText(); apply.disabled = false; }
          catch { apply.disabled = true; }
        }
        if (updated) (focus?.disabled ? select : focus ?? select).focus();
      }
    }
  }

  function close({restoreFocus = true} = {}) {
    if (!opened) return;
    const previous = origin;
    origin = null;
    opened = false;
    session++;
    if (dialog.open) dialog.close();
    fields.replaceChildren();
    drafts.clear();
    activeId = null;
    preview.textContent = '';
    destination.textContent = '';
    mode = 'picker';
    editingId = null;
    trigger = null;
    pending = false;
    if (titleInput) titleInput.value = textInput.value = '';
    onClose?.(previous, {restoreFocus});
  }

  function addManagement() {
    actions = el('div');
    actions.className = 'post-template-actions';
    add = button('Eigene Vorlage erstellen', 'plus', () => showEditor(add));
    capture = button('Editorinhalt als Vorlage', 'copy', () => showEditor(capture, null, true));
    edit = button('Bearbeiten', 'edit', () => showEditor(edit, ownSelected()));
    up = button('Nach oben', 'chevron-up', () => move(-1, up));
    down = button('Nach unten', 'chevron-down', () => move(1, down));
    askDelete = button('Löschen', 'trash', showDelete);
    actions.append(add, capture, edit, up, down, askDelete);
    body.append(actions);

    function move(step, focus) {
      const selected = ownSelected();
      if (!selected) return;
      void changePersonal(() => personalStore.move(personal, selected.id, step), () => personalKey(selected.id), 'Reihenfolge gespeichert.', focus);
    }

    form = el('form');
    form.className = 'post-template-manager';
    editHeading = el('h3');
    editHeading.id = 'post-template-manager-title';
    form.setAttribute('aria-labelledby', editHeading.id);
    const nameLabel = el('label', 'Name');
    nameLabel.htmlFor = 'post-template-name';
    titleInput = el('input');
    titleInput.id = 'post-template-name';
    titleInput.type = 'text';
    titleInput.required = true;
    titleInput.maxLength = POST_TEMPLATE_LIMITS.title;
    const textLabel = el('label', 'Textbaustein oder Hashtags');
    textLabel.htmlFor = 'post-template-text';
    textInput = el('textarea');
    textInput.id = 'post-template-text';
    textInput.required = true;
    textInput.rows = 6;
    textInput.maxLength = POST_TEMPLATE_LIMITS.text;
    save = button('Vorlage speichern', 'check', null, 'button primary', 'submit');
    form.append(editHeading, nameLabel, titleInput, textLabel, textInput, save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (mode !== 'edit') return;
      const draft = {id: editingId, title: titleInput.value, text: textInput.value};
      void changePersonal(() => personalStore.save(personal, draft),
        next => personalKey(draft.id ?? next.at(-1).id), 'Vorlage gespeichert.');
    });

    confirm = el('section');
    confirm.className = 'post-template-manager post-template-delete';
    deleteLabel = el('h3');
    remove = button('Vorlage löschen', 'trash', () => {
      if (mode !== 'delete') return;
      const oldIndex = personal.findIndex(item => item.id === editingId);
      void changePersonal(() => personalStore.remove(personal, editingId), next => {
        const selected = next[Math.min(oldIndex, next.length - 1)];
        return selected ? personalKey(selected.id) : POST_TEMPLATES[0].id;
      }, 'Vorlage gelöscht.');
    }, 'button primary post-template-danger');
    confirm.append(deleteLabel, remove);
    dialog.append(form, confirm);
  }

  function ensure() {
    if (dialog) return;
    dialog = el('dialog');
    dialog.id = 'post-template-picker';
    dialog.className = 'saved-text-picker post-template-picker';
    dialog.setAttribute('aria-labelledby', 'post-template-title');
    const head = el('header');
    head.className = 'saved-text-head';
    const title = el('h2', 'Vorlagen');
    title.id = 'post-template-title';
    destination = el('p');
    destination.className = 'saved-text-destination';
    const label = el('label', 'Vorlage');
    label.htmlFor = 'post-template-format';
    select = el('select');
    select.id = 'post-template-format';
    select.className = 'saved-text-search';
    head.append(title, destination, label, select);

    body = el('div');
    body.className = 'saved-text-body';
    fields = el('div');
    fields.className = 'post-template-fields';
    const section = el('section');
    section.className = 'saved-text-preview';
    preview = el('pre');
    preview.className = 'saved-text-preview-content';
    section.append(el('strong', 'Vorschau'), preview);
    body.append(fields, section);
    dialog.append(head, body);

    if (personalStore) addManagement();

    const foot = el('footer');
    foot.className = 'saved-text-footer';
    status = el('div');
    status.className = 'saved-text-status';
    status.setAttribute('role', 'status');
    const footerActions = el('div');
    footerActions.className = 'saved-text-actions';
    cancel = button('Abbrechen', 'arrow-left', back);
    cancelLabel = cancel.children[1];
    apply = button('Einfügen', 'copy', () => {
      if (!opened || apply.disabled || mode !== 'picker') return;
      try {
        if (!allowed()) throw Error('Editor geändert. Vorlage neu öffnen.');
        if (onChoose(currentText(), origin) !== true) throw Error('Einfügen fehlgeschlagen.');
        close();
      } catch (error) { status.textContent = error.message; }
    }, 'button primary');
    footerActions.append(cancel, apply);
    foot.append(status, footerActions);
    dialog.append(foot);
    document.body.append(dialog);

    select.addEventListener('change', () => choose());
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      back();
    });
    dialog.addEventListener('close', () => { if (!dialog.open && opened) close(); });
  }

  return {
    open(target) {
      if (opened || !allowed()) return false;
      ensure();
      origin = target;
      destination.textContent = origin?.label ?? '';
      destination.hidden = !destination.textContent;
      let errorMessage = '';
      if (personalStore) {
        try {
          personal = personalStore.read();
          storageReady = true;
        } catch (error) {
          storageReady = false;
          personal = [];
          errorMessage = error.message;
        }
      }
      renderOptions();
      choose({remember: false});
      status.textContent = errorMessage;
      try { dialog.showModal(); }
      catch { origin = null; return false; }
      opened = true;
      select.focus();
      return true;
    },
    close,
    get isOpen() { return opened; }
  };
}
