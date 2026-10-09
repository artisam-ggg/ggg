import { describe, it, expect } from "vitest";
import {
  validateParticipantName,
  validateContactNumber,
  containsProfanityOrHateSpeech,
  normalizeLeetspeak,
} from "./name-filter";

describe("normalizeLeetspeak", () => {
  it("converts common leetspeak substitutions to standard letters", () => {
    expect(normalizeLeetspeak("@ss")).toBe("ass");
    expect(normalizeLeetspeak("b!tch")).toBe("bitch");
    expect(normalizeLeetspeak("sh1t")).toBe("shit");
    expect(normalizeLeetspeak("f00l")).toBe("fool");
    expect(normalizeLeetspeak("h4cker")).toBe("hacker");
    expect(normalizeLeetspeak("t3st")).toBe("test");
  });

  it("handles mixed case and symbols", () => {
    expect(normalizeLeetspeak("P@$$w0rd")).toBe("password");
  });
});

describe("containsProfanityOrHateSpeech", () => {
  it("identifies clear profanity and bad words", () => {
    expect(containsProfanityOrHateSpeech("fuck")).toBe(true);
    expect(containsProfanityOrHateSpeech("shit")).toBe(true);
    expect(containsProfanityOrHateSpeech("bitch")).toBe(true);
    expect(containsProfanityOrHateSpeech("asshole")).toBe(true);
    expect(containsProfanityOrHateSpeech("dickhead")).toBe(true);
    expect(containsProfanityOrHateSpeech("bastard")).toBe(true);
  });

  it("identifies racist slurs and hate speech", () => {
    expect(containsProfanityOrHateSpeech("nigger")).toBe(true);
    expect(containsProfanityOrHateSpeech("nigga")).toBe(true);
    expect(containsProfanityOrHateSpeech("chink")).toBe(true);
    expect(containsProfanityOrHateSpeech("spic")).toBe(true);
    expect(containsProfanityOrHateSpeech("kike")).toBe(true);
    expect(containsProfanityOrHateSpeech("gook")).toBe(true);
    expect(containsProfanityOrHateSpeech("faggot")).toBe(true);
  });

  it("catches obfuscated / leetspeak profanity and racist terms", () => {
    expect(containsProfanityOrHateSpeech("f u c k")).toBe(true);
    expect(containsProfanityOrHateSpeech("f_u_c_k")).toBe(true);
    expect(containsProfanityOrHateSpeech("f-u-c-k")).toBe(true);
    expect(containsProfanityOrHateSpeech("sh1t")).toBe(true);
    expect(containsProfanityOrHateSpeech("b!tch")).toBe(true);
    expect(containsProfanityOrHateSpeech("n1gger")).toBe(true);
    expect(containsProfanityOrHateSpeech("n1gg4")).toBe(true);
    expect(containsProfanityOrHateSpeech("a$$hole")).toBe(true);
  });

  it("does not false-positive on clean, legitimate gaming names", () => {
    expect(containsProfanityOrHateSpeech("Alice")).toBe(false);
    expect(containsProfanityOrHateSpeech("Bob_Builder")).toBe(false);
    expect(containsProfanityOrHateSpeech("Assassin99")).toBe(false);
    expect(containsProfanityOrHateSpeech("PassionateGamer")).toBe(false);
    expect(containsProfanityOrHateSpeech("Classic_Player")).toBe(false);
    expect(containsProfanityOrHateSpeech("ScunthorpeHero")).toBe(false);
    expect(containsProfanityOrHateSpeech("KnightRider")).toBe(false);
  });
});

describe("validateParticipantName", () => {
  it("accepts valid names", () => {
    const res = validateParticipantName("ProGamer99");
    expect(res.valid).toBe(true);
    expect(res.error).toBeUndefined();
  });

  it("accepts names with hyphens, underscores, and single spaces", () => {
    expect(validateParticipantName("Player-One").valid).toBe(true);
    expect(validateParticipantName("Cool_User").valid).toBe(true);
    expect(validateParticipantName("Super Gamer").valid).toBe(true);
  });

  it("rejects names that are too short or empty", () => {
    expect(validateParticipantName("").valid).toBe(false);
    expect(validateParticipantName("   ").valid).toBe(false);
    expect(validateParticipantName("A").valid).toBe(false);
  });

  it("rejects names that exceed 50 characters", () => {
    const longName = "A".repeat(51);
    expect(validateParticipantName(longName).valid).toBe(false);
  });

  it("rejects names with disallowed characters, HTML, or code injections", () => {
    expect(validateParticipantName("<script>").valid).toBe(false);
    expect(validateParticipantName("Player!#$").valid).toBe(false);
    expect(validateParticipantName("User@domain").valid).toBe(false);
    expect(validateParticipantName("Emoji😎").valid).toBe(false);
  });

  it("rejects names containing profanity or racist terms with helpful error message", () => {
    const res = validateParticipantName("bad_n1gger_123");
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/prohibited or offensive/i);
  });
});

describe("validateContactNumber", () => {
  it("accepts valid phone numbers in international and local formats", () => {
    expect(validateContactNumber("+1-555-123-4567").valid).toBe(true);
    expect(validateContactNumber("+639171234567").valid).toBe(true);
    expect(validateContactNumber("09171234567").valid).toBe(true);
    expect(validateContactNumber("(123) 456-7890").valid).toBe(true);
    expect(validateContactNumber("@player_tg").valid).toBe(true);
  });

  it("rejects contact numbers that are too short (< 5 chars)", () => {
    expect(validateContactNumber("123").valid).toBe(false);
    expect(validateContactNumber("").valid).toBe(false);
  });

  it("rejects contact numbers that exceed 30 chars", () => {
    expect(validateContactNumber("1".repeat(31)).valid).toBe(false);
  });

  it("rejects contact numbers with invalid characters", () => {
    expect(validateContactNumber("<script>123").valid).toBe(false);
  });
});

