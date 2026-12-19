import { describe, expect, it } from "vitest";
import { isAllowedRedirectUri, mcpResourceUrl, passkeyRpId, passkeysAvailable, validateRedirectUri } from "./auth-config";

describe("mcpResourceUrl", () => {
  it("is BETTER_AUTH_URL + /api/mcp, without a double slash", () => {
    expect(mcpResourceUrl({ BETTER_AUTH_URL: "https://light.example.com/" } as unknown as NodeJS.ProcessEnv)).toBe(
      "https://light.example.com/api/mcp",
    );
  });
});

describe("redirect URIs", () => {
  it.each([
    "https://claude.ai/api/mcp/auth_callback",
    "https://claude.com/api/mcp/auth_callback",
    "http://localhost:53682/callback",
    "http://127.0.0.1:8080/callback",
    "http://localhost/callback",
  ])("allows %s", (uri) => expect(isAllowedRedirectUri(uri)).toBe(true));

  it.each([
    "https://evil.example/api/mcp/auth_callback",
    "https://claude.ai/api/mcp/auth_callback?x=1",
    "https://claude.ai.evil.example/api/mcp/auth_callback",
    "https://localhost:3000/callback",
    "http://user:pw@localhost/callback",
    "http://localhost/callback#frag",
    "http://10.0.0.1/callback",
    "not a url",
  ])("refuses %s", (uri) => expect(isAllowedRedirectUri(uri)).toBe(false));

  it("needs Better Auth's own match too", () => {
    expect(validateRedirectUri("http://localhost:1/cb", ["http://localhost/cb"], false)).toBe(false);
    expect(validateRedirectUri("https://evil.example/cb", ["https://evil.example/cb"], true)).toBe(false);
    expect(validateRedirectUri("https://claude.ai/api/mcp/auth_callback", [], true)).toBe(true);
  });
});

describe("passkeys", () => {
  const env = (url: string) => ({ BETTER_AUTH_URL: url }) as unknown as NodeJS.ProcessEnv;
  it("use the host of BETTER_AUTH_URL as relying party ID", () => {
    expect(passkeyRpId(env("https://light.example.com/"))).toBe("light.example.com");
    expect(passkeyRpId(env("http://localhost:3000"))).toBe("localhost");
  });

  it("are offered on https and on localhost only", () => {
    expect(passkeysAvailable(env("https://light.example.com"))).toBe(true);
    expect(passkeysAvailable(env("http://localhost:3000"))).toBe(true);
    expect(passkeysAvailable(env("http://light.example.com"))).toBe(false);
  });
});
