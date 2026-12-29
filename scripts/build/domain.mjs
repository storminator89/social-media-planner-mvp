import {readFile} from 'node:fs/promises';
import {assetType} from '../../modules/security/asset-type.mjs';
import {createBundle} from './bundle.mjs';
import {collectAssets} from './assets.mjs';
import {syncBrowserModules} from './shared.mjs';

// Separate entry graph. Only this build accepts Google sessions directly.
// Deploying it requires a pinned installation and an exact custom domain.
export async function buildDomain() {
  await syncBrowserModules();
  const assets = await collectAssets();
  for (const name of ['zugang.js', 'sitzung.js', 'zugang.css']) {
    const source = new URL('../../domain/browser/' + name, import.meta.url);
    assets['/auth/' + name] = {
      type: assetType(name.slice(name.lastIndexOf('.'))),
      body: await readFile(source, 'utf8')
    };
  }
  for (const [path, asset] of Object.entries(assets)) {
    if (asset.type.startsWith('text/html') && !asset.body.includes('<head>')) throw Error('Missing document head');
    // Keep the domain Worker below the free-tier code limit. Only approved
    // artwork and typefaces use the static binding, never planner uploads.
    if (path.startsWith('/designer/assets/')) {
      if (
        !/^\/designer\/assets\/(art|fonts)\/[a-z\d-]+\.(?:webp|woff2?)$/.test(path) ||
        asset.encoding !== 'base64'
      )
        throw Error('Unexpected public design asset');
      assets[path] = {type: asset.type, designAsset: true};
    }
  }
  const output = await createBundle(
    'worker/domain.mjs',
    entry =>
      '\nconst assets=' +
      JSON.stringify(assets) +
      ';\nexport default ' +
      entry +
      '.createDomainHandler({assets});\n'
  );
  return {output, label: 'custom-domain Google login Worker'};
}
