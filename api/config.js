// Runtime config for the browser: the visitor's stable id + source tag, mode, and the flags
// the UI needs. The client-side environment key is public by design.
import { send } from '../lib/http.js';
import { identify } from '../lib/identity.js';
import { mode, identityFlags, killSwitch, ctaCopy, jsonValue } from '../lib/flagsmith.js';
import { store } from '../lib/store.js';
import { EXPERIMENT_FLAG } from '../lib/config.js';

export default async function handler(req, res) {
  const who = identify(req, res);
  const flags = await identityFlags(who.id, { source: who.source });
  const ks = await killSwitch();
  send(res, 200, {
    id: who.id, source: who.source,
    mode: mode.flags, adminMode: mode.admin, resultsMode: mode.results, store: store.kind,
    clientKey: process.env.FLAGSMITH_CLIENT_KEY || '',
    sdkApiUrl: process.env.FLAGSMITH_SDK_API_URL || '',
    eventsUrl: process.env.FLAGSMITH_EVENTS_URL || '',
    experimentFlag: EXPERIMENT_FLAG,
    imageDuels: Boolean(flags.image_duels?.enabled) && !ks.blockImages,
    imageMaxKb: Number(jsonValue(flags.image_duels?.value, {}).max_kb || 160),
    kill: ks.active ? { blockNewDuels: ks.blockNewDuels, message: ks.message } : null,
    copy: await ctaCopy(),
  });
}
