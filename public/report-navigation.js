// The inbox doesn't filter comments by period. Keep just the matching report's
// display options on its return link, never arbitrary query strings or URLs.
const cleanProvider = value => ['facebook', 'instagram'].includes(value) ? value : '';
const cleanDays = value => ['7', '90'].includes(value) ? value : '30';

export function reportFilters(search) {
  const params = new URLSearchParams(search);
  return {
    provider: cleanProvider(params.get('provider')),
    days: cleanDays(params.get('days')),
    mode: params.get('mode') === 'history' ? 'history' : 'metrics'
  };
}

export function reportQuery({provider, days, mode}) {
  const params = new URLSearchParams();
  if (cleanProvider(provider)) params.set('provider', provider);
  if (cleanDays(days) !== '30') params.set('days', days);
  if (mode === 'history') params.set('mode', mode);
  return params.size ? '?' + params : '';
}
