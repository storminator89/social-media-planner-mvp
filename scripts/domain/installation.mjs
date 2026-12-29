import {mkdir, readFile, writeFile, lstat, realpath, rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, relative} from 'node:path';
import {storageKeys} from './keys.mjs';
import {
  domainHost,
  validLabel,
  validLegalLink,
  tenantId,
  callbackPath,
  digest,
  generateSecret
} from '../../modules/identity/policy.mjs';

export class InstallationError extends Error {}
const designBinding = Object.freeze({
  binding: 'DESIGN_ASSETS',
  directory: '../../public/designer/assets',
  run_worker_first: true,
  html_handling: 'none',
  not_found_handling: 'none'
});
export const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
export async function planDomain({
  origin,
  name,
  registration = 'invite',
  privacy,
  legal,
  'database-id': databaseId
}) {
  const host = domainHost(origin);
  if (!host || host.length > 180)
    throw new InstallationError('Bitte gib eine vollständige HTTPS-Adresse ohne Pfad an.');
  if (!validLabel(name ?? host.split('.')[0].slice(0, 58)))
    throw new InstallationError('Bitte gib einen kurzen Namen für den Kundenbereich an.');
  if (!['invite', 'open', 'closed'].includes(registration))
    throw new InstallationError('Wähle invite, open oder closed.');
  if ((privacy !== undefined && !validLegalLink(privacy)) || (legal !== undefined && !validLegalLink(legal)))
    throw new InstallationError('Bitte prüfe die HTTPS-Links zu Datenschutz und Impressum.');
  if (databaseId !== undefined && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId))
    throw new InstallationError('Ungültige D1-Datenbank-ID.');
  const id = await tenantId(origin),
    database = id + '-data',
    bucket = id + '-media';
  const directory = '.takt-domains/' + host;
  const config = {
    name: id,
    main: '../../dist/domain/index.js',
    assets: designBinding,
    compatibility_date: '2025-11-01',
    workers_dev: false,
    preview_urls: false,
    observability: {enabled: false},
    no_bundle: true,
    routes: [{pattern: host, custom_domain: true}],
    vars: {
      TAKT_SITE_ID: id,
      TAKT_SITE_ORIGIN: origin,
      TAKT_DOMAIN_NAME: name ?? host.split('.')[0].slice(0, 58),
      TAKT_REGISTRATION: registration,
      ...(privacy ? {TAKT_PRIVACY_URL: privacy} : {}),
      ...(legal ? {TAKT_LEGAL_URL: legal} : {})
    },
    d1_databases: [
      {binding: 'DB', database_name: database, database_id: databaseId, migrations_dir: './migrations'}
    ],
    r2_buckets: [{binding: 'BUCKET', bucket_name: bucket}],
    // The standalone queue and delivery monitor assume a one-minute tick.
    // Sites uses a separate owner-bound timer with its own grace period.
    triggers: {crons: ['* * * * *']}
  };
  return {host, origin, id, directory, config, database, bucket, redirect: origin + callbackPath};
}

async function folder(path) {
  await mkdir(path, {mode: 0o700}).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  const stat = await lstat(path);
  if (!stat.isDirectory() || (process.platform !== 'win32' && (stat.mode & 0o077) !== 0))
    throw new InstallationError('Der Zielordner muss privat sein.');
}

async function appendOnly(path, content) {
  try {
    await writeFile(path, content, {flag: 'wx', mode: 0o600});
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (!(await lstat(path)).isFile() || (await readFile(path, 'utf8')) !== content)
      throw new InstallationError('Bestehende Datei weicht ab. Prüfe die Installation vor dem Update.');
    return false;
  }
}
export async function installDomain(plan, root = projectRoot) {
  const {id, directory, origin, config} = plan;
  if (!config.d1_databases[0].database_id) throw new InstallationError('Die D1-Datenbank fehlt.');
  const store = join(root, '.takt-domains'),
    dest = join(root, directory);
  await folder(store);
  await folder(dest);
  // Disallow accidental reuse of the same D1 binding across local deployments.
  // The runtime also checks the immutable installation row on every access.
  const key = join(store, config.d1_databases[0].database_id.toLowerCase() + '.owner');
  const firstBinding = await appendOnly(key, id + '\n');
  const firstConfig = await appendOnly(join(dest, 'wrangler.json'), JSON.stringify(config, null, 2) + '\n');
  const fresh = firstBinding && firstConfig;
  if (fresh) {
    await writeFile(join(dest, 'storage-keys.json'), JSON.stringify(storageKeys()) + '\n', {
      flag: 'wx',
      mode: 0o600
    });
  }
  const count = await syncMigrations(plan, root);
  return {count, fresh};
}

async function syncMigrations({directory, id, origin}, root) {
  const dest = join(root, directory);
  const migrations = join(dest, 'migrations');
  await folder(migrations);
  const schema = await readFile(join(projectRoot, 'domain/identity.sql'), 'utf8');
  // Both SQL literals are generated from the strictly validated DNS host.
  await appendOnly(
    join(migrations, '9000_domain.sql'),
    schema + `\nINSERT INTO domain_installation(id,site_id,origin) VALUES(1,'${id}','${origin}');\n`
  );
  const journal = JSON.parse(await readFile(join(projectRoot, 'drizzle/meta/_journal.json'), 'utf8'));
  for (const entry of journal.entries) {
    if (!/^\d{4}_[a-z0-9_]+$/.test(entry.tag)) throw new InstallationError('Unbekannte Migration.');
    const file = entry.tag + '.sql';
    await appendOnly(join(migrations, file), await readFile(join(projectRoot, 'drizzle', file), 'utf8'));
  }
  return journal.entries.length + 1;
}

async function existing(origin, root) {
  const plan = await planDomain({origin, name: 'Takt'});
  const {directory, database, id, host, bucket} = plan;
  const dest = join(root, directory);
  if ((await realpath(dest)) !== join(await realpath(root), directory))
    throw new InstallationError('Ungültiger Installationsordner.');
  await folder(dest);
  const config = JSON.parse(await readFile(join(dest, 'wrangler.json'), 'utf8'));
  if (
    config.vars?.TAKT_SITE_ID !== id ||
    config.vars?.TAKT_SITE_ORIGIN !== origin ||
    config.d1_databases?.[0]?.database_name !== database ||
    config.r2_buckets?.[0]?.bucket_name !== bucket ||
    config.routes?.length !== 1 ||
    config.routes[0].pattern !== host ||
    config.routes[0].custom_domain !== true ||
    config.workers_dev !== false ||
    config.preview_urls !== false ||
    config.name !== id ||
    config.main !== '../../dist/domain/index.js'
  )
    throw new InstallationError('Installation passt nicht zur Domain.');
  const dbId = config.d1_databases[0].database_id;
  if (
    !/^[a-f0-9-]{36}$/i.test(dbId) ||
    (await readFile(join(root, '.takt-domains', dbId.toLowerCase() + '.owner'), 'utf8')) !== id + '\n'
  )
    throw new InstallationError('Zuordnung der Datenbank prüfen.');
  return {...plan, dest};
}

export async function updateDomain(origin, root = projectRoot) {
  const plan = await existing(origin, root);
  const path = join(plan.dest, 'wrangler.json');
  if (!(await lstat(path)).isFile()) throw new InstallationError('Ungültige Worker-Konfiguration.');
  const original = await readFile(path, 'utf8');
  const config = JSON.parse(original);
  if (!Object.hasOwn(config, 'assets')) {
    const temp = path + '.' + generateSecret() + '.tmp';
    const updated = JSON.stringify({...config, assets: designBinding}, null, 2) + '\n';
    if (original !== (await readFile(path, 'utf8')))
      throw new InstallationError('Konfiguration geändert. Bitte erneut versuchen.');
    await writeFile(temp, updated, {flag: 'wx', mode: 0o600});
    await rename(temp, path);
  } else if (!Object.entries(designBinding).every(([key, v]) => config.assets?.[key] === v)) {
    throw new InstallationError('Vorhandene Assets-Konfiguration prüfen. Takt benötigt DESIGN_ASSETS.');
  }
  return syncMigrations(plan, root);
}

export async function operatorInvite(origin, root = projectRoot, now = Date.now()) {
  const {directory, database, id, dest} = await existing(origin, root);
  const code = generateSecret(),
    hash = await digest(code);
  const sqlPath = join(dest, 'operator-' + now + '.sql'),
    linkPath = join(dest, 'operator-' + now + '.txt');
  // Output files are private and ignored. Only the digest goes to D1.
  await writeFile(
    sqlPath,
    `DELETE FROM domain_invites WHERE role='operator' AND granted_to IS NULL
      AND EXISTS(SELECT 1 FROM domain_installation WHERE site_id='${id}');
INSERT INTO domain_invites (invite_hash,role,issued_ms,expires_ms)
  SELECT '${hash}','operator',${now},${now + 3600000}
    WHERE EXISTS(SELECT 1 FROM domain_installation WHERE site_id='${id}')
      AND NOT EXISTS(SELECT 1 FROM domain_accounts WHERE role='operator');\n`,
    {mode: 0o600, flag: 'wx'}
  );
  await writeFile(linkPath, origin + '/anmelden#einladung=' + code + '\n', {mode: 0o600, flag: 'wx'});
  return {directory, database, sql: relative(root, sqlPath), link: relative(root, linkPath)};
}
