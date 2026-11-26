// The pre-registered decision rule (EXPERIMENT.md section 8), as code, so /lab and the tests use
// exactly the same logic. Pure function: no I/O.
import { TARGET, GUARDRAIL_WORSE_LIMIT } from './config.js';
import { SRM_ALPHA as SRM_ALPHA_EXPORT } from './stats.js';

export function decide({ primary, guardrail, srm, now = Date.now(), stopAt, target = TARGET }) {
  const exposed = primary.control.n + primary.variant.n;
  const locked = stopAt ? now < new Date(stopAt).getTime() : false;
  const reasons = [];
  let call;
  const guardrailWorse = 1 - guardrail.winProbability; // P(variant has a LOWER duel_published rate)
  const guardrailOk = guardrailWorse < GUARDRAIL_WORSE_LIMIT;
  const [lo, hi] = primary.credibleInterval95;

  if (srm && srm.srm) {
    call = 'invalid_srm';
    reasons.push(`Sample-ratio mismatch: p = ${srm.p.toExponential(2)} < ${SRM_ALPHA_EXPORT}. The split is not 50/50, so the result is not trusted.`);
  } else if (lo > 0 && guardrailOk) {
    call = 'ship_variant';
    reasons.push('The 95% interval for the create_click difference is above zero.');
    reasons.push(`Guardrail holds: ${(guardrailWorse * 100).toFixed(0)}% chance the variant publishes less (limit ${GUARDRAIL_WORSE_LIMIT * 100}%).`);
  } else if (lo > 0 && !guardrailOk) {
    call = 'keep_control_guardrail';
    reasons.push('The variant wins on create_click, but fails the guardrail:');
    reasons.push(`${(guardrailWorse * 100).toFixed(0)}% chance it publishes fewer duels (limit ${GUARDRAIL_WORSE_LIMIT * 100}%).`);
  } else if (hi < 0) {
    call = 'keep_control';
    reasons.push('The 95% interval for the create_click difference is below zero: control is better.');
  } else {
    call = 'inconclusive';
    reasons.push('The 95% interval for the create_click difference crosses zero. No winner; control stays the default.');
  }
  const underpowered = exposed < target.min;
  if (underpowered) reasons.push(`Underpowered: ${exposed} exposed voters, below the planned minimum of ${target.min}.`);
  return { call, locked, underpowered, exposed, guardrailWorse, reasons, label: LABELS[call] };
}

export const LABELS = {
  ship_variant: 'Ship "Your turn" card',
  keep_control: 'Keep the plain link',
  keep_control_guardrail: 'Keep the plain link (guardrail failed)',
  inconclusive: 'Inconclusive',
  invalid_srm: 'Invalid: sample-ratio mismatch',
};
