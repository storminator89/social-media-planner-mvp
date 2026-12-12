// Run before the planner starts so authorization codes never reach its URL handling.
if (location.pathname === '/api/providers/pinterest/oauth/callback') {
  const outcome = document.currentScript.dataset.outcome;
  const result = ['linked','cancelled'].includes(outcome) ? outcome : 'failed';
  history.replaceState(null,'','/?pinterest=' + result + '#connections');
}
