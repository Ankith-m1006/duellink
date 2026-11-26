// Pre-registered experiment constants (see EXPERIMENT.md). Do not edit after the experiment starts.
export const EXPERIMENT_FLAG = 'post_vote_cta';
export const CONTROL = 'plain_link';
export const VARIANT = 'your_turn_card';
export const VARIANTS = [CONTROL, VARIANT];
export const WEIGHTS = { [CONTROL]: 50, [VARIANT]: 50 };
export const PRIMARY_METRIC = 'create_click';
export const GUARDRAIL_METRIC = 'duel_published';
export const TARGET = { min: 300, max: 600 };
// Fixed stop time: Sun 29 Nov 2026 15:00 IST. STOP_AT env only exists for tests / rehearsals.
export const STOP_AT = process.env.STOP_AT || '2026-11-29T15:00:00+05:30';
export const GUARDRAIL_WORSE_LIMIT = 0.8;
export const SOURCES = ['real', 'qa', 'sim'];

export const DEFAULT_COPY = {
  [CONTROL]: { link: 'Make your own duel' },
  [VARIANT]: {
    heading: 'Your turn',
    sub: 'Ask your own friends the same thing. It is already filled in.',
    button: 'Publish my duel',
    edit: 'Change the options',
  },
};

export const DEFAULT_FLAGS = {
  [EXPERIMENT_FLAG]: { enabled: true, value: CONTROL },
  post_vote_cta_copy: { enabled: true, value: JSON.stringify(DEFAULT_COPY) },
  image_duels: { enabled: false, value: JSON.stringify({ rollout_percent: 0, max_kb: 160 }) },
  kill_switch: { enabled: false, value: JSON.stringify({ block_new_duels: true, block_images: true, message: 'New duels are paused for a few minutes. Voting still works.' }) },
};
