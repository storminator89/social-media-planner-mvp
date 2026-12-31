import {paintLandscape} from '../horizon.js';

const byId = id => document.getElementById(id);
const login = byId('login');
if (login) {
  // Only restore fixed planner screens. Never send the full browser URL.
  const hash = location.hash;
  const parts = ('/' + hash).split('&format=');
  const knownFormat =
    parts.length === 1 ||
    (parts.length === 2 &&
      parts[0].startsWith('/#designer?motiv=') &&
      login.dataset.formats.split(' ').includes(parts[1]));
  if (login.elements.destination.value === '/' && knownFormat && login.dataset.views.split(' ').includes(parts[0])) {
    login.elements.destination.value = '/' + hash;
  } else if (hash.startsWith('#einladung=')) {
    // Send the invitation in the same-origin form body only.
    history.replaceState(null, '', location.pathname);
    const token = hash.slice('#einladung='.length);
    if (/^[\w-]{43}$/.test(token)) {
      login.elements.invite.value = token;
      byId('heading').textContent = 'Einladung annehmen';
      byId('registration').textContent = 'Wähle dein Google-Konto für diesen Zugang.';
    } else byId('registration').textContent = 'Die Einladung ist unvollständig. Öffne den Link erneut.';
  }
  login.addEventListener('submit', () => (login.querySelector('button').disabled = true));
  window.addEventListener('pageshow', () => (login.querySelector('button').disabled = false));
  // An expired session may already have the sign-in form at the planner URL.
  // A notification click focuses that window instead of opening a new one.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'takt-push-open' && !login.elements.invite.value) {
        login.elements.destination.value = '/#versandwarnungen';
      }
    });
  }
}

const logout = byId('logout');
if (logout && location.hash.startsWith('#einladung=')) {
  history.replaceState(null, '', location.pathname);
  const notice = document.createElement('p');
  notice.setAttribute('role', 'status');
  notice.textContent = 'Du bist bereits angemeldet. Melde dich ab und öffne die Einladung erneut.';
  logout.before(notice);
}
if (logout && 'serviceWorker' in navigator) {
  const device = (async () => {
    const registration = await navigator.serviceWorker.getRegistration('/versandwarnungen/');
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subscription.endpoint));
    logout.elements.device.value = btoa(String.fromCharCode(...new Uint8Array(bytes)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
  })().catch(() => {});
  logout.addEventListener('submit', async event => {
    event.preventDefault();
    logout.querySelector('button').disabled = true;
    await Promise.race([device, new Promise(resolve => setTimeout(resolve, 1500))]);
    logout.submit();
  });
}

const invite = byId('invite');
if (invite) {
  const status = byId('result'),
    input = byId('invitation');
  invite.addEventListener('submit', async event => {
    event.preventDefault();
    if (invite.getAttribute('aria-busy') === 'true') return;
    invite.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch('/auth/invite', {
        method: 'POST',
        body: new URLSearchParams(new FormData(invite))
      });
      if (!response.ok) {
        status.textContent =
          response.status === 429
            ? 'Widerrufe erst die offenen Einladungen.'
            : 'Einladung nicht erstellt. Bitte melde dich erneut an.';
        return;
      }
      const {invite: token} = await response.json();
      if (!/^[\w-]{43}$/.test(token)) throw Error();
      invite.hidden = true;
      input.value = location.origin + '/anmelden#einladung=' + token;
      byId('link').hidden = byId('revoke').hidden = false;
      status.textContent = 'Gib den Link nur der eingeladenen Person.';
      byId('copy').focus();
    } catch {
      status.textContent = 'Einladung nicht bestätigt. Bitte öffne dein Konto erneut.';
    } finally {
      invite.removeAttribute('aria-busy');
    }
  });
  byId('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = 'Einladungslink kopiert.';
    } catch {
      input.focus();
      input.select();
      status.textContent = 'Markierten Link kopieren.';
    }
  });
  window.addEventListener('pagehide', () => {
    input.value = '';
  });
}

const canvas = document.querySelector('canvas'),
  context = canvas.getContext('2d', {alpha: false});
function paint() {
  if (!context) return;
  const scale = Math.min(devicePixelRatio || 1, 1.5, 2200 / innerWidth, 1440 / innerHeight);
  const w = Math.round(innerWidth * scale),
    h = Math.round(innerHeight * scale);
  if (w <= 0 || h <= 0) return;
  const compact = innerWidth < 840;
  const account = compact && logout;
  paintLandscape(context, {
    w,
    h,
    scale,
    x0: w * (compact ? 0.5 : 0.294),
    y0: h * (account ? 0.136 : compact ? 0.234 : 0.495),
    radius: Math.min(w * 0.135, h * (account ? 0.055 : compact ? 0.084 : 0.101)),
    minute: 1065,
    panorama: true,
    scene: 'sail'
  });
}
paint();
let frame;
window.addEventListener('resize', () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(paint);
});

const access = byId('access');
if (access) {
  const result = byId('member-result'),
    list = byId('members'),
    more = byId('more');
  const dialog = access.querySelector('dialog'),
    confirm = dialog.querySelector('[value=confirm]');
  let after = '',
    loaded = false,
    loading = false,
    pending;
  function showMember(member) {
    const row = document.createElement('div'),
      label = document.createElement('span'),
      button = document.createElement('button');
    function update() {
      label.textContent = member.email + (member.blocked ? ' · Gesperrt' : '');
      button.textContent = member.blocked ? 'Freigeben' : 'Sperren';
      button.toggleAttribute('data-block', !member.blocked);
      button.setAttribute('aria-label', button.textContent + ' · ' + member.email);
    }
    update();
    button.type = 'button';
    button.className = 'secondary';
    button.addEventListener('click', () => {
      if (pending) return;
      pending = {member, button, update};
      byId('change-label').textContent = member.blocked ? 'Zugang freigeben?' : 'Zugang sperren?';
      byId('change-email').textContent = member.email;
      byId('change-detail').textContent = member.blocked
        ? 'Die Anmeldung ist wieder möglich. Termine müssen neu freigegeben werden.'
        : 'Alle Sitzungen enden und offene Takt-Termine werden abgesagt. Laufende und bereits beim Anbieter geplante Veröffentlichungen können noch versendet werden.';
      confirm.textContent = button.textContent;
      confirm.toggleAttribute('data-block', !member.blocked);
      dialog.returnValue = 'cancel';
      dialog.showModal();
    });
    row.append(label, button);
    list.append(row);
  }
  async function loadMembers() {
    if (loading) return;
    loading = true;
    more.disabled = true;
    try {
      const response = await fetch('/auth/members?after=' + encodeURIComponent(after));
      if (!response.ok) throw Error();
      const page = await response.json();
      for (const row of page.members) {
        showMember(row);
        after = row.id;
      }
      more.hidden = !page.more;
      loaded = true;
      result.textContent = '';
    } catch {
      result.textContent = 'Zugänge konnten nicht geladen werden. Öffne dein Konto erneut.';
    } finally {
      loading = false;
      more.disabled = false;
    }
  }
  access.addEventListener('toggle', () => {
    if (access.open && !loaded) void loadMembers();
  });
  more.addEventListener('click', loadMembers);
  dialog.addEventListener('close', async () => {
    if (!pending) return;
    const {member, button, update} = pending;
    if (dialog.returnValue !== 'confirm') {
      pending = null;
      return;
    }
    const body = new URLSearchParams({
      member: member.id,
      version: String(member.version),
      action: member.blocked ? 'enable' : 'block',
      proof: logout.elements.proof.value
    });
    button.disabled = true;
    try {
      const response = await fetch('/auth/members', {method: 'POST', body});
      if (!response.ok) throw Error();
      member.blocked = !member.blocked;
      member.version++;
      update();
      result.textContent = member.blocked ? 'Zugang gesperrt.' : 'Zugang freigegeben.';
    } catch {
      result.textContent = 'Änderung nicht bestätigt. Bitte lade dein Konto erneut.';
    } finally {
      pending = null;
      button.disabled = false;
      button.focus();
    }
  });
}
