import {PlannerError} from '../data/domain.mjs';
const key = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const uuid = value => typeof value === 'string' && key.test(value);
const invalid = () =>
  new PlannerError(400, 'INVALID_DESIGN', 'Bitte Größe, Bilder und Inhalte des Designs prüfen.');
function requireBody(body, properties) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== properties.length ||
    !properties.every(p => Object.hasOwn(body, p))
  )
    throw invalid();
}

export {invalid, requireBody, uuid};
