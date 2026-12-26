import {CHANNELS} from './data-client/planner-targets.mjs';

export const channelNames=Object.fromEntries(CHANNELS.map(c=>[c.id,c.name]));
export const metricIcons={date:'layers',reactions:'heart',comments:'message',shares:'send',views:'eye',
  score:'chart',saves:'bookmark',clicks:'pinterest',outbound:'link'};
export function metricLabels(provider){
  const labels={interactions:'Interaktionen',comments:'Kommentare',shares:'Teilungen',
    reactions:['facebook','linkedin'].includes(provider)?'Reaktionen':'Likes',views:'Aufrufe',
    score:'Punkte',saves:'Gemerkt',clicks:'Pin-Klicks',outbound:'Link-Klicks'};
  if(['threads','x','bluesky'].includes(provider))Object.assign(labels,{comments:'Antworten',shares:'Reposts'});
  if(provider==='mastodon')Object.assign(labels,{reactions:'Favoriten',comments:'Antworten',shares:'Boosts'});
  return labels;
}
export function metricOrder(provider){
  if(provider==='reddit')return ['score','comments'];
  if(provider==='pinterest')return ['saves','clicks','outbound'];
  const keys=['reactions','comments'];
  if(!['instagram','youtube','linkedin'].includes(provider))keys.push('shares');
  if(['youtube','threads','tiktok'].includes(provider))keys.push('views');
  return keys;
}
export function sourceLabel(provider){
  return {
    linkedin:'In Takt bestätigte Beiträge der ausgewählten Unternehmensseite',
    pinterest:'In Takt veröffentlichte Pins · Klicks und Speicherungen im Zeitraum',
    reddit:'In Takt veröffentlichte Beiträge · Reddit-Punkte können schwanken',
    bluesky:'Öffentliche eigene Beiträge ohne Antworten und Reposts',
    mastodon:'Öffentliche eigene Beiträge auf kanoa.de ohne Antworten und Boosts',
    youtube:'Öffentliche Videos des Kanals · Titel und Beschreibung',
    x:'Eigene Beiträge ohne Antworten und Reposts',
    tiktok:'Öffentliche Videos des Kontos · Videobeschreibungen',
    threads:'Beiträge des verbundenen Threads-Kontos'
  }[provider]||'In Takt bestätigte Beiträge dieses Kontos';
}
export const needsAccess={
  linkedin:'Verbinde eine LinkedIn-Unternehmensseite mit Leserechten. Der persönliche Login reicht für die Auswertung nicht aus.',
  reddit:'Verbinde Reddit mit Lesezugriff und Beitragsfreigabe.',
  pinterest:'Verbinde ein Pinterest-Unternehmenskonto mit Zugriff auf Pins und Statistiken.',
  mastodon:'Verbinde dein Mastodon-Profil auf kanoa.de.',
  youtube:'Verbinde deinen YouTube-Kanal mit Lesezugriff.',
  threads:'Für Threads muss der Betreiber die Statistikfreigabe aktivieren. Verbinde danach das Konto mit Zugriff auf Insights.',
  tiktok:'Für TikTok muss der Betreiber die Videoliste freischalten. Verbinde danach das Konto mit Lesezugriff auf öffentliche Videos.',
  x:'Für X sind eine API-Kostenfreigabe, die serverseitige Analysefreigabe und ein verbundenes X-Profil erforderlich.'
};
