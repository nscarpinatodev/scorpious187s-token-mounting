import { MODULE_ID, SETTING_DEBUG } from './constants.js';
import { makeLogger } from './lib.js';

// The family's shared logger (scorpious187s-lib). Debug lines follow this
// module's debug setting and stay silent before it is registered.
const base = makeLogger(MODULE_ID, undefined, { debugSetting: SETTING_DEBUG });

export const log = {
  info: base.log,
  warn: base.warn,
  error: base.error,
  debug: (...a) => base.debug('[debug]', ...a),
};

/**
 * Run `fn`; if it throws, log once per `label` and return `fallback`. For work
 * inside core's handlers, where an exception would break the interaction.
 */
export const guarded = base.guarded;
