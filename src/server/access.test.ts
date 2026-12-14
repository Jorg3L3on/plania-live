import { describe, expect, it } from "vitest";
import { accessFor, isAllowedGithubId, parseAllowedGithubId } from "./access";

describe("parseAllowedGithubId", () => {
  it("accepts a plain numeric id, trimmed", () => {
    expect(parseAllowedGithubId("583231")).toBe("583231");
    expect(parseAllowedGithubId(" 583231\n")).toBe("583231");
  });

  it("fails closed on missing or malformed values", () => {
    for (const raw of [undefined, null, "", "  ", "0", "-1", "12a", "octocat", "1,2", "1 2", "1.5", "0123"]) {
      expect(parseAllowedGithubId(raw)).toBeNull();
    }
  });
});

describe("isAllowedGithubId", () => {
  it("matches the GitHub profile id (number) and the stored account id (string)", () => {
    expect(isAllowedGithubId(583231, "583231")).toBe(true);
    expect(isAllowedGithubId("583231", "583231")).toBe(true);
  });

  it("rejects any other account", () => {
    expect(isAllowedGithubId(583232, "583231")).toBe(false);
    expect(isAllowedGithubId("5832310", "583231")).toBe(false);
    expect(isAllowedGithubId(" 583231", "583231")).toBe(false);
  });

  it("rejects everything when no id is configured", () => {
    expect(isAllowedGithubId(583231, null)).toBe(false);
    expect(isAllowedGithubId("583231", null)).toBe(false);
  });

  it("rejects non-id values", () => {
    for (const id of [undefined, null, 583231.5, NaN, -583231, {}, ["583231"], true]) {
      expect(isAllowedGithubId(id, "583231")).toBe(false);
    }
  });
});

describe("accessFor", () => {
  it("is anonymous without a session", () => {
    expect(accessFor(null, "583231")).toBe("anonymous");
  });

  it("lets only the allowed GitHub account in", () => {
    expect(accessFor({ githubId: "583231" }, "583231")).toBe("owner");
    expect(accessFor({ githubId: "1" }, "583231")).toBe("denied");
    expect(accessFor({ githubId: null }, "583231")).toBe("denied");
  });

  it("denies a signed-in user when the allowlist is unset", () => {
    expect(accessFor({ githubId: "583231" }, null)).toBe("denied");
  });
});
