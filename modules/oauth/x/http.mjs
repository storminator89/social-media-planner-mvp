// Compatibility entry point for integrations using the original X adapter.
// The shared implementation has no provider-specific contract dependency.
import {createDeadline as deadline} from '../deadline.mjs';
import {createHTTP as http} from '../provider-http.mjs';

export const createDeadline = deadline;
export const createHTTP = http;
