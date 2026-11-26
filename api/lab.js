// GET /api/lab?source=real|qa|sim|all  public experiment readout: Flagsmith results (when connected),
// our local event copy (fallback), SRM, the decision rule, flag states and the audit log.
import { send, query } from '../lib/http.js';
import { summary } from '../lib/experiment.js';
import { experimentResults, envFlags, auditFeed, mode } from '../lib/flagsmith.js';
import { store } from '../lib/store.js';

export default async function handler(req, res) {
  const q = query(req);
  const [local, flagsmith, flags, audit, duels] = await Promise.all([
    summary(q.source || 'real'), experimentResults(), envFlags(), auditFeed(25), store.hgetall('stats:duels'),
  ]);
  send(res, 200, { mode, store: store.kind, local, flagsmith, flags, audit, duels, now: new Date().toISOString() });
}
