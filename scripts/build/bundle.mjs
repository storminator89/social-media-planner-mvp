import {readFile, realpath} from 'node:fs/promises';
import {resolve, dirname, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const namedImports = /^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?\s*$/gm;
const declaration = /^export\s+(?=(?:async\s+)?(?:function|class|const|let)\s+([\w$]+))/gm;
const exportList = /^export\s*\{([^}]+)\}[ \t]*;[ \t]*$/gm;

export function bindings(list) {
  const members = list.trim().replace(/,$/, '').split(',');
  return members.map(member => {
    const match = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(member.trim());
    if (!match) throw Error('Unsupported named binding: ' + member);
    return {name: match[1], alias: match[2] ?? match[1]};
  });
}

export function collectExports(source, path) {
  const names = new Map();
  function expose(local, external) {
    if (names.has(external)) throw Error('Duplicate export ' + external + ' in ' + path);
    names.set(external, local);
  }
  source = source.replace(declaration, (_, name) => {
    expose(name, name);
    return '';
  });
  source = source.replace(exportList, (_, list) => {
    for (const {name, alias} of bindings(list)) expose(name, alias);
    return '';
  });
  if (/^\s*(?:import|export)\s/m.test(source)) throw Error('Unsupported module syntax: ' + path);
  return {source, names};
}

export function property(key, local) {
  return key === local ? key : key + ':' + local;
}

async function serverSource(path) {
  const [folder] = relative(root, path).split(sep);
  if (!['worker', 'modules'].includes(folder) || !path.endsWith('.mjs') || (await realpath(path)) !== path) {
    throw Error('Unexpected server dependency: ' + path);
  }
  return readFile(path, 'utf8');
}

// Restricted named ESM only. Every target gets an isolated dependency graph.
// Reject unknown syntax and missing imports before emitting a Worker.
export async function createBundle(entryFile, exportEntry) {
  const graph = new Map(),
    pending = new Set();
  let output = '// Generated local Worker artifact. No Site identity, provisioning or deployment.\n';

  async function bundle(path) {
    if (pending.has(path)) throw Error('Circular server dependency: ' + path);
    if (graph.has(path)) return graph.get(path);
    pending.add(path);
    let source = await serverSource(path);
    let imports = '';
    for (const [statement, list, specifier] of source.matchAll(namedImports)) {
      if (!specifier.startsWith('.')) throw Error('Only relative server imports supported: ' + specifier);
      const dependency = await bundle(resolve(dirname(path), specifier));
      const members = bindings(list).map(({name, alias}) => {
        if (!dependency.names.has(name))
          throw Error('Missing export ' + name + ' from ' + specifier + ' in ' + path);
        return property(name, alias);
      });
      imports += 'const {' + members.join(',') + '}=' + dependency.id + ';\n';
      source = source.replace(statement, '');
    }

    const result = collectExports(source, path);
    const id = 'serverModule' + graph.size;
    const exports = Array.from(result.names, ([key, local]) => property(key, local));
    const record = {id, names: result.names};
    graph.set(path, record);
    pending.delete(path);
    output +=
      '\nconst ' + id + '=(()=>{\n' + imports + result.source + '\nreturn {' + exports.join(',') + '};\n})();\n';
    return record;
  }
  const entry = await bundle(resolve(root, entryFile));
  // Some entry points expose more than one factory from the same graph.
  // Never load a second copy: module-private configuration identity matters.
  function reference(name) {
    const dependency = graph.get(resolve(root, name));
    if (!dependency) throw Error('Module outside this entry graph: ' + name);
    return dependency.id;
  }
  return output + exportEntry(entry.id, reference);
}
