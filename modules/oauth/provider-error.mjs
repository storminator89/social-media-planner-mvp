// Local machine codes only. No upstream messages, payloads or credentials.
export class ProviderError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function fail(code) {
  throw new ProviderError(code);
}
