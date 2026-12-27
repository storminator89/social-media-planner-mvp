// Compatibility entry point for integrations using the original X adapter.
// The shared implementation has no provider-specific contract dependency.
import {createDeadline} from '../deadline.mjs';
import {createHTTP} from '../provider-http.mjs';

export {createDeadline, createHTTP};
