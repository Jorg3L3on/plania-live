import { describe, expect, it } from "vitest";
import { isNeonUrl } from "./index";

describe("isNeonUrl", () => {
  it("uses Neon's HTTP driver only for Neon hosts", () => {
    expect(isNeonUrl("postgres://u:p@ep-cool-name-123.us-east-2.aws.neon.tech/db?sslmode=require")).toBe(true);
    expect(isNeonUrl("postgres://u:p@ep-cool-name-123-pooler.eu-central-1.aws.neon.tech/db")).toBe(true);
  });

  it("uses plain Postgres for anything else", () => {
    expect(isNeonUrl("postgres://postgres@localhost:5432/plania_light")).toBe(false);
    expect(isNeonUrl("postgres://u:p@db.example.com/db")).toBe(false);
    expect(isNeonUrl("postgres://u:p@neon.tech.evil.com/db")).toBe(false);
    expect(isNeonUrl("not a url")).toBe(false);
  });
});
