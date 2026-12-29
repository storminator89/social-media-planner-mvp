const types=new Map([
  ['.html','text/html; charset=utf-8'],
  ['.js','text/javascript; charset=utf-8'],
  ['.mjs','text/javascript; charset=utf-8'],
  ['.css','text/css; charset=utf-8'],
  ['.svg','image/svg+xml'],
  ['.woff','font/woff'],
  ['.woff2','font/woff2'],
  ['.webp','image/webp']
]);

export function assetType(extension){
  return types.get(extension);
}
