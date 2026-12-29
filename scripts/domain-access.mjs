import {parseArgs} from 'node:util';
import {operatorInvite} from './domain/installation.mjs';

try {
  const {values} = parseArgs({options: {origin: {type: 'string'}}, strict: true, allowPositionals: false});
  const invite = await operatorInvite(values.origin);
  console.log(`Betreiberzugang freischalten\n  wrangler d1 execute ${invite.database} --remote --config ${invite.directory}/wrangler.json --file ${invite.sql}
Danach den Link in ${invite.link} nur selbst öffnen. Der Link gilt einmalig für eine Stunde und nur solange der Betreiberzugang noch frei ist.`);
} catch {
  console.error(
    'Prüfe die vorbereitete Installation. Aufruf mit npm run domain:access -- --origin https://takt.example.org'
  );
  process.exitCode = 1;
}
