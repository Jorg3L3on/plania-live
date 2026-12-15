import { describe, expect, it } from "vitest";
import { accessFor, isOwnerEmail, parseOwnerEmail } from "./access";

describe("parseOwnerEmail", () => {
  it("accepts an email, trimmed and lowercased", () => {
    expect(parseOwnerEmail("owner@example.com")).toBe("owner@example.com");
    expect(parseOwnerEmail(" Owner@Example.COM\n")).toBe("owner@example.com");
  });

  it("fails closed on missing or malformed values", () => {
    for (const raw of [undefined, null, "", "  ", "owner", "owner@", "@example.com", "a b@example.com", "owner@example"]) {
      expect(parseOwnerEmail(raw)).toBeNull();
    }
  });
});

describe("isOwnerEmail", () => {
  it("matches regardless of case", () => {
    expect(isOwnerEmail("owner@example.com", "owner@example.com")).toBe(true);
    expect(isOwnerEmail("OWNER@example.com", "owner@example.com")).toBe(true);
  });

  it("rejects any other email, and everything when no owner is configured", () => {
    expect(isOwnerEmail("other@example.com", "owner@example.com")).toBe(false);
    expect(isOwnerEmail("owner@example.com.evil", "owner@example.com")).toBe(false);
    expect(isOwnerEmail("owner@example.com", null)).toBe(false);
  });

  it("rejects non-string values", () => {
    for (const email of [undefined, null, 1, {}, ["owner@example.com"], true]) {
      expect(isOwnerEmail(email, "owner@example.com")).toBe(false);
    }
  });
});

describe("accessFor", () => {
  it("is anonymous without a session", () => {
    expect(accessFor(null, "owner@example.com")).toBe("anonymous");
  });

  it("lets only the owner in", () => {
    expect(accessFor({ email: "owner@example.com" }, "owner@example.com")).toBe("owner");
    expect(accessFor({ email: "other@example.com" }, "owner@example.com")).toBe("denied");
  });

  it("denies a signed-in user when OWNER_EMAIL is unset", () => {
    expect(accessFor({ email: "owner@example.com" }, null)).toBe("denied");
  });
});
