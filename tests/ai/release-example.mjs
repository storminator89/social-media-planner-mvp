export const sample={
  linkedin:'Wie sichern wir Lernmaterial, wenn eine Plattform ausfällt? Mit dem neuen Export lässt sich ein ganzer Kurs lokal aufbewahren.',
  facebook:'Ein Klick für eine Sicherung aller Lektionen. Im neuen Release lassen sich komplette Kurse exportieren.',
  thread:['Kursarchiv statt Copy & Paste.','Der Export fasst die Lektionen in einem Archiv zusammen.','Welche Lerninhalte sichert ihr schon lokal?'],
  instagram:'Ein Kurs, ein Archiv, immer dabei. Was gehört in dein Lernpaket?',
  visual:'Ein offenes Paket mit bunt sortierten Karteikarten.',
  short:{caption:'So nimmst du deinen Kurs mit.',scenes:[
    {heading:'Ein Kurs',text:'Wie sicherst du alle Lektionen aus deinem Kurs?'},
    {heading:'Einmal auswählen',text:'Im neuen Release wählst du den Kurs aus.'},
    {heading:'Alle Lektionen',text:'Dann exportierst du alle Lektionen in einem Schritt.'},
    {heading:'Lokal sichern',text:'Das Archiv kannst du jetzt lokal aufbewahren.'},
    {heading:'Was fehlt?',text:'Was soll im nächsten Release noch dazu kommen?'}]},
  followup:'Ein Backup ist erst nützlich, wenn sich die Daten wieder öffnen lassen. Wie prüft ihr eure Kursarchive?'
};
export const repo='https://github.com/acme/academy';
export const config={goal:'Kursleitungen beim Sichern von Lernmaterial helfen',topics:'Lernen, Kurse',audience:'Lehrende',
  auto:false,brandId:null,sources:[{url:repo,kind:'release'}]};
export const fixture={publicTransport:async()=>Response.json({name:'Kursexport für Teams',tag_name:'v2.1',body:'Export aller Lektionen eines Kurses als Archiv.',
  draft:false,prerelease:false}),resultFor:()=>sample};
export async function sourceFor(app){
  async function ask(input){
    const res=await app.send(input,'alice',{},'radar');
    if(!res.ok)throw Error('Invalid source config '+await res.text());
    return res.json();
  }
  const state=await ask({action:'save',version:(await ask()).version,config});
  return ask({action:'refresh',version:state.version});
}
