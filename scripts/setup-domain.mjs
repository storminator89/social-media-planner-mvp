import {parseArgs} from 'node:util';
import {planDomain, installDomain, updateDomain, InstallationError} from './domain/installation.mjs';

const options = Object.fromEntries(
  ['origin', 'name', 'registration', 'database-id', 'privacy', 'legal'].map(key => [key, {type: 'string'}])
);
options.sync = {type: 'boolean'};
try {
  const {values} = parseArgs({options, strict: true, allowPositionals: false});
  const plan = await planDomain(values);
  const {database, bucket, directory, id, redirect} = plan;
  console.log(`Takt · ${plan.host}\nSite-ID   ${id}\nGoogle    ${redirect}`);
  if (values.sync) {
    if (Object.keys(values).length !== 2) throw new InstallationError('Bei --sync nur die --origin angeben.');
    const count = await updateDomain(values.origin);
    console.log(`${count} Migrationen und DESIGN_ASSETS vorbereitet. Zugangsdaten unverändert.`);
  } else if (!values['database-id']) {
    console.log(`\nNeue private Speicher anlegen\n  wrangler d1 create ${database}\n  wrangler r2 bucket create ${bucket}
Danach denselben Aufruf um --database-id und die neue D1-ID ergänzen.`);
  } else {
    const {count, fresh} = await installDomain(plan);
    if (fresh)
      console.log(
        `Speicherschlüssel in ${directory}/storage-keys.json privat sichern. Nur beim Einrichten hochladen.`
      );
    console.log(`\n${directory}/wrangler.json · ${count} Migrationen
Vor der Freigabe die Domain, den Google-Client und die privaten Speicher prüfen.
Anleitung in docs/eigene-domain.md`);
  }
} catch (error) {
  if (error instanceof InstallationError) console.error(error.message);
  console.error(
    'Aufruf mit npm run setup:domain -- --origin https://takt.example.org --name "Meine Firma" [--registration invite|open|closed] [--database-id UUID]'
  );
  process.exitCode = 1;
}
