import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createPlannerCommands, recentDraftIds, focusComposerField} from '../../public/planner-commands.js';

const app = readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');

export function installPlannerClicks(ctx, source = app) {
  const start = source.indexOf('function plannerClickHandler()');
  const end = source.indexOf("\n$('#composer-form').addEventListener", start);
  if (start < 0) {
    // Optional old-version comparison supplied to queue-calendar-jump.test.
    if (source === app) throw new Error('Missing planner click handler');
    return vm.runInContext(
      source.split('\n').find(line => line.startsWith("document.addEventListener('click',async")),
      ctx
    );
  }
  if (end <= start) throw new Error('Missing end of planner commands');
  Object.assign(ctx, {createPlannerCommands, recentDraftIds, focusComposerField});
  ctx.composerChannelMedia ??= null;
  return vm.runInContext(source.slice(start, end), vm.isContext(ctx) ? ctx : vm.createContext(ctx));
}

export function clickAction(action, fields) {
  let click;
  installPlannerClicks({
    ...fields,
    document: {
      addEventListener: (name, fn) => {
        if (name === 'click') click = fn;
      }
    }
  });
  return click({target: {closest: () => ({dataset: {action}})}});
}
