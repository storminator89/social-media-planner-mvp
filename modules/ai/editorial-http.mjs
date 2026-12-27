import {briefing} from './briefing.mjs';
import {teams} from './team-space.mjs';
import {morning} from './morning.mjs';
import {experiments} from './experiments.mjs';
import {outcomes} from './outcomes.mjs';
import {campaigns} from './campaigns.mjs';
import {radar} from './radar.mjs';
import {controlled} from './morning-access.mjs';
import {weeklyPlan} from './weekly.mjs';
import {boundedJSON, OAuthHttpError} from '../oauth/http-primitives.mjs';
import {BrandError} from './knowledge.mjs';
import {contentType, error, json, invalidBrand} from './http-response.mjs';
import {editorialGenerator} from './generation.mjs';

// Define body budgets and public failure messages alongside the handler.
// Only Radar and the weekly planner can generate content in these requests.
export const editorialActions = new Map([
  ['morning', {run: morning, code: 'MORNING_UNAVAILABLE', label: 'Morgenbriefing'}],
  ['briefing', {run: briefing, code: 'BRIEFING_UNAVAILABLE', label: 'Briefing'}],
  ['teams', {run: teams, code: 'TEAM_UNAVAILABLE', label: 'Kundenbereich', limit: 128 * 1024}],
  ['experiments', {run: experiments, code: 'TRIALS_UNAVAILABLE', label: 'Tests'}],
  ['results', {run: outcomes, code: 'RESULTS_UNAVAILABLE', label: 'Messwerte', limit: 64 * 1024}],
  ['campaigns', {run: campaigns, code: 'CAMPAIGNS_UNAVAILABLE', label: 'Kampagnen'}],
  ['radar', {run: radar, code: 'RADAR_UNAVAILABLE', label: 'Content Radar', mayGenerate: true}],
  [
    'weekly',
    {run: weeklyPlan, code: 'WEEKLY_UNAVAILABLE', label: 'Wochenplan', mayGenerate: true, allowLocal: true}
  ]
]);

export async function editorialRequest({request, env, owner, url, performanceScope, transport, options}, action) {
  const {run, code, label, limit = 16384, mayGenerate, allowLocal} = action;
  const {origin} = url;
  if (!allowLocal && (url.protocol !== 'https:' || (env.TAKT_SITE_ORIGIN && env.TAKT_SITE_ORIGIN !== origin)))
    return error(403, 'RADAR_ORIGIN', 'Bitte die ursprüngliche Takt-Seite öffnen.');
  const read = request.method === 'GET';
  if (!read && !contentType.test(request.headers.get('Content-Type') ?? ''))
    return error(415, 'JSON_REQUIRED', 'JSON erforderlich.');
  try {
    const args = {env, owner, origin, json, error};
    if (!allowLocal) args.transport = options.publicTransport;
    if (mayGenerate) {
      args.managed = await controlled({env, owner, origin});
      args.generate = editorialGenerator(transport, options.timeoutMs ?? 60000);
      args.performanceScope = performanceScope;
    }
    args.now = performanceScope.clock();
    args.body = read ? undefined : await boundedJSON(request, limit, 5000);
    return await run(args);
  } catch (cause) {
    if (cause instanceof OAuthHttpError) return error(cause.status, cause.code, 'Bitte Eingabe prüfen.');
    if (cause instanceof BrandError) return invalidBrand(cause);
    return error(503, code, label + ' momentan nicht verfügbar.');
  }
}
