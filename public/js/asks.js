// Is "Yes" a clear answer to this question? Not for "this or that", and not for "which one".
const CLOSED = /^(?:(?:and|so|then|also|but) )?(?:may|shall|should|can|could|do|does|did|is|are|will|would|has|have|want|ok|okay|ready)\b/i;
const ASKS_FOR = /^(?:(?:and|so|then|also|but) )?(?:which|what|who|when|where|how|why)\b|\b(?:know|remember|tell|say|decide|choose) (?:me |us )?(?:which|what|who|when|where|how|why)\b/i;

export function isYesNo(text) {
  const asked = text.match(/[^.!?]*\?/g) ?? [];
  const closed = (question) => {
    const parts = question.split(/[:;,–—]\s+/).map((part) => part.trim());
    return !/\bor\b/i.test(question) && parts.some((part) => CLOSED.test(part)) && !parts.some((part) => ASKS_FOR.test(part));
  };
  return asked.length > 0 && asked.every(closed);
}
