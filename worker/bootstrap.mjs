import {CHANNELS} from './model.js';
import {createTaktStore} from './data-client/takt-adapter.mjs';
window.TaktConfig={
  domainAccount:window.document?.documentElement?.dataset?.domainAccount==='true',
  enableHostedProviderCallbacks:true,
  storageMode:'server',storageLabel:'Server-Speicher',storageTitle:'Geschützter Planer',
  storageDescription:'Planung und Bilder werden für dein Konto auf dem Server gespeichert.',
  scheduleButtonLabel:'In Planung speichern',timezone:'Europe/Berlin'
};
window.TaktStore=createTaktStore({activeOnly:true,timezone:window.TaktConfig.timezone,channels:CHANNELS,onTimezone:zone=>{window.TaktConfig.timezone=zone;}});
await import('./app.js');
