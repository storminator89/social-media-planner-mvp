const reasons=Object.freeze({
  disabled:'Automatischer Versand ist für diesen Kanal deaktiviert.',
  offline:'Der Zeitdienst antwortet gerade nicht. Prüfe den Termin später erneut.',
  reel_too_far:'Facebook-Reels lassen sich höchstens 29 Tage im Voraus planen.',
  facebook_too_soon:'Wähle für Facebook einen Termin mit mindestens 11 Minuten Vorlauf.',
  too_soon:'Wähle einen Termin mit mindestens einer Minute Vorlauf.',
  too_late:'Wähle einen Termin innerhalb der nächsten 30 Tage.',
  access_expires:'Die Kontofreigabe läuft vor dem Versand ab. Wähle einen früheren Termin oder erneuere die Freigabe.',
  unavailable:'Der Termin kann gerade nicht freigegeben werden. Prüfe den gespeicherten Beitrag.'
});

export function scheduleIssueMessage(code) {
  if(code===undefined)return '';
  if(typeof code!=='string'||!Object.hasOwn(reasons,code))throw Error('Ungültige Terminangabe.');
  return reasons[code];
}

function deadline(scheduledAt,nativeFacebook) {
  const ms=typeof scheduledAt==='string'?Date.parse(scheduledAt):NaN;
  return Number.isFinite(ms)&&new Date(ms).toISOString()===scheduledAt?ms-(nativeFacebook?11:1)*60000:NaN;
}

export function scheduleTooSoon(scheduledAt,now=Date.now(),nativeFacebook=false) {
  const end=deadline(scheduledAt,nativeFacebook);
  return !Number.isSafeInteger(now)||!Number.isFinite(end)||now>end;
}

// A review might remain open until after the last possible confirmation.
// Keep the boundary inclusive to match the server and avoid overflowing setTimeout.
export function watchScheduleDeadline(scheduledAt,onExpired,{nativeFacebook=false,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}={}) {
  const end=deadline(scheduledAt,nativeFacebook);
  let timer=null,closed=false;
  function check() {
    if(closed)return;
    const time=now();
    if(!Number.isSafeInteger(time)||!Number.isFinite(end)||time>end) {
      closed=true;
      onExpired();
      return;
    }
    timer=setTimer(check,Math.min(end-time+1,2147483647));
  }
  check();
  return ()=>{
    if(closed)return;
    closed=true;
    if(timer!==null)clearTimer(timer);
  };
}
