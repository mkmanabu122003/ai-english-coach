export const RATE_LIMITS = {
  DAILY_TEXT_MAX: 20,
  DAILY_VOICE_MAX: 5,
  VOICE_MAX_DURATION_SEC: 180,
};

export const FREE_PLAN_LIMITS = {
  DAILY_TEXT_MAX: 3,
  DAILY_VOICE_MAX: 0,
};

export const INACTIVE_ALERT_DAYS = 5;

export const CONTEXT_WINDOW_SIZE = 5;
export const CONTEXT_RESET_MINUTES = 60;
export const MAX_TEXT_LENGTH = 2000;
export const LINE_MAX_LENGTH = 5000;
export const MAX_BUBBLES = 3;
/** Used by every AI reply and weekly report (English and Spanish bots). */
export const AI_MODEL = "claude-sonnet-5-6";
/** Low keeps replies quick enough for LINE's short-lived reply token. */
export const AI_EFFORT = "low";
/**
 * Upper limit for one response. The model's thinking counts toward this, so it
 * must be well above the visible reply length; the prompts control the length.
 */
export const AI_MAX_TOKENS = 4000;
export const AI_TIMEOUT_MS = 30000;
export const MAX_RETRIES = 3;
export const PUSH_BATCH_SIZE = 10;
export const PUSH_BATCH_DELAY_MS = 200;

/** Re-assess user level every N total chats (text + voice) */
export const LEVEL_REASSESS_INTERVAL = 30;
