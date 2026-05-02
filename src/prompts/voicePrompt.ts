import { TargetLanguage } from "../config/languages";

const VOICE_ADDITION_EN = `The user sent a voice message; the user content above is the speech-to-text transcription of their English.

When calling provide_coaching_feedback for voice input:
- Treat this as spoken guiding English. Comment briefly on naturalness/intonation cues you can infer from the wording.
- The fluency score MUST be a 1-5 integer (NOT null) for voice. Estimate from word choice, pause markers, and hesitations visible in the transcript.
- Begin formatted_response with: 🎤 あなたの発言: "[transcription excerpt]"
- Then continue with the standard structure (✅ / 📝 / 💡 3層 / 🎯 / 🔄 5軸スコア).
- Stay within 500 Japanese characters.`;

const VOICE_ADDITION_ES = `The user sent a voice message; the user content above is the speech-to-text transcription of their Spanish.

When calling provide_coaching_feedback for voice input:
- Treat this as spoken Spanish. Comment briefly on naturalness you can infer from word choice and rhythm cues.
- The fluency score MUST be a 1-5 integer (NOT null) for voice.
- Begin formatted_response with: 🎤 あなたの発言: "[transcription excerpt]"
- Then continue with the standard structure (✅ / 📝 / 💡 3層 / 🎯 / 🔄 5軸スコア).
- Stay within 500 Japanese characters.`;

export function getVoiceAddition(lang: TargetLanguage = "en"): string {
  return lang === "es" ? VOICE_ADDITION_ES : VOICE_ADDITION_EN;
}

/** @deprecated Use getVoiceAddition() instead */
export const VOICE_ADDITION = VOICE_ADDITION_EN;
