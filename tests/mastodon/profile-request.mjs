import {boundedMastodonRequest} from '../../public/mastodon-request.js';

// Keep the production ESM adapter intact. The simulated page owns only its
// fetch implementation, so it cannot make a live provider request.
export const profileRequest = fetcher => (path,options,policy) =>
  boundedMastodonRequest(path,options,{...policy,fetcher});
