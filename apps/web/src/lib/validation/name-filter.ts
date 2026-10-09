/**
 * Name filter and moderation rules for tournament participant usernames.
 * Rejects profanity, bad words, hate speech, and racist/offensive terms.
 */

const LEET_MAP: Record<string, string> = {
  "@": "a",
  "4": "a",
  "3": "e",
  "1": "i",
  "!": "i",
  "|": "i",
  "0": "o",
  "$": "s",
  "5": "s",
  "7": "t",
  "+": "t",
  "8": "b",
};

/**
 * Normalizes common leetspeak substitutions to standard lowercase ASCII.
 */
export function normalizeLeetspeak(input: string): string {
  let result = input.toLowerCase();
  for (const [leet, normal] of Object.entries(LEET_MAP)) {
    result = result.replaceAll(leet, normal);
  }
  return result;
}

/**
 * Severe slurs, hate speech, and profanities.
 * Checked both on word boundaries and in stripped text.
 */
const SEVERE_PATTERNS = [
  // Racial and ethnic slurs
  /n+i+g+g+[e3a]+r*/i,
  /n+i+g+g+a+/i,
  /n+i+g+g+u+h+/i,
  /c+h+i+n+k+/i,
  /g+o+o+k+/i,
  /k+i+k+e+/i,
  /s+p+i+c+/i,
  /w+e+t+b+a+c+k+/i,
  /c+o+o+n+/i,
  /r+a+g+h+e+a+d+/i,
  /t+o+w+e+l+h+e+a+d+/i,

  // Homophobic, transphobic, and hate slurs
  /f+a+g+g+o+t+/i,
  /f+a+g+/i,
  /d+y+k+e+/i,
  /t+r+a+n+n+y+/i,
  /s+h+e+m+a+l+e+/i,

  // Severe profanity / obscenity
  /f+u+c+k+/i,
  /m+o+t+h+e+r+f+u+c+k+/i,
  /c+u+n+t+/i,
  /t+w+a+t+/i,
  /w+h+o+r+e+/i,
  /s+l+u+t+/i,
];

/**
 * Context-sensitive vulgar words (enforce word boundaries to prevent Scunthorpe false positives like Assassin).
 */
const BOUNDED_PATTERNS = [
  /\b(s+h+i+t+[a-z]*)\b/i,
  /\bb+i+t+c+h+[a-z]*\b/i,
  /\ba+s+s+h+o+l+e+[a-z]*\b/i,
  /\bd+i+c+k+h+e+a+d+[a-z]*\b/i,
  /\bb+a+s+t+a+r+d+[a-z]*\b/i,
  /\bc+o+c+k+s+u+c+k+[a-z]*\b/i,
  /\bp+u+s+s+y+\b/i,
  /\bd+i+c+k+\b/i,
  /\bc+o+c+k+\b/i,
  /\ba+s+s+\b/i,
];

/**
 * Safe words that might contain substrings of vulgarities (e.g., assassin, classic).
 */
const SAFE_EXCEPTIONS = [
  /assassin/gi,
  /classic/gi,
  /passionate/gi,
  /scunthorpe/gi,
  /knight/gi,
];

/**
 * Checks whether the given string contains offensive language, racial slurs, or profanity.
 */
export function containsProfanityOrHateSpeech(raw: string): boolean {
  if (!raw || typeof raw !== "string") return false;

  let normalized = normalizeLeetspeak(raw);
  
  // Strip out known safe exception words before checking for embedded substrings
  for (const safe of SAFE_EXCEPTIONS) {
    normalized = normalized.replace(safe, "");
  }

  const stripped = normalized.replace(/[^a-z0-9]/g, "");

  // 1. Check severe patterns on normalized and collapsed strings
  for (const regex of SEVERE_PATTERNS) {
    if (regex.test(normalized) || regex.test(stripped)) {
      return true;
    }
  }

  // 2. Check bounded patterns
  for (const regex of BOUNDED_PATTERNS) {
    if (regex.test(normalized)) {
      return true;
    }
  }

  // 3. Check stripped against bounded words (e.g., "a_s_s_h_o_l_e" or "s-h-i-t")
  const strippedBounded = [
    /asshole/,
    /bitch/,
    /shit/,
    /dickhead/,
    /bastard/,
    /cocksuck/,
  ];
  for (const regex of strippedBounded) {
    if (regex.test(stripped)) {
      return true;
    }
  }

  return false;
}

export type NameValidationResult = {
  valid: boolean;
  error?: string;
};

/**
 * Validates a tournament participant's display name.
 * Enforces:
 * - Length: 2 to 50 characters (after trim).
 * - Characters: Letters, numbers, spaces, hyphens, and underscores only.
 * - Moderation: No profanity, bad words, racial slurs, or hate speech.
 */
export function validateParticipantName(name: string): NameValidationResult {
  const trimmed = name?.trim() ?? "";

  if (trimmed.length < 2) {
    return { valid: false, error: "Name must be at least 2 characters long." };
  }

  if (trimmed.length > 50) {
    return { valid: false, error: "Name must be at most 50 characters long." };
  }

  // Disallow control characters, code injection, scripts, HTML, emojis, or arbitrary punctuation
  const allowedCharsRegex = /^[a-zA-Z0-9_\- ]+$/;
  if (!allowedCharsRegex.test(trimmed)) {
    return {
      valid: false,
      error: "Name can only contain letters, numbers, spaces, hyphens, and underscores.",
    };
  }

  if (containsProfanityOrHateSpeech(trimmed)) {
    return {
      valid: false,
      error: "Name contains prohibited or offensive language. Please choose a respectful display name.",
    };
  }

  return { valid: true };
}

export type ContactValidationResult = {
  valid: boolean;
  error?: string;
};

/**
 * Validates a tournament participant's contact number or contact handle.
 * Accepts digits, optional '+', dashes, spaces, parentheses, or '@handle'.
 * Enforces length between 5 and 30 characters.
 */
export function validateContactNumber(contact: string): ContactValidationResult {
  const trimmed = contact?.trim() ?? "";

  if (trimmed.length < 5) {
    return { valid: false, error: "Contact number must be at least 5 characters long." };
  }

  if (trimmed.length > 30) {
    return { valid: false, error: "Contact number must be at most 30 characters long." };
  }

  // Allow standard international phone digits/separators or @handle
  const contactRegex = /^[+]?[a-zA-Z\d\s().\-@_]{5,30}$/;
  if (!contactRegex.test(trimmed)) {
    return {
      valid: false,
      error: "Contact number contains invalid characters.",
    };
  }

  return { valid: true };
}

