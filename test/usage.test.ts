import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { discover, fetchUsage } from "../server/usage.js";

const answer = (value: object) => async () => `a notice\n${JSON.stringify(value)}\n1 loop, best of 1: 1 sec per loop\n`;
const input = { launcher: "/x/hermes" };
const signedIn = { signedIn: true, failed: false, plan: "Plus", planCredit: 12.3456, boughtCredit: 0, periodEnd: "2030-01-03T04:00:00Z" };

describe("fetchUsage", () => {
  it("reports plan credit with its reset date and leaves out an empty purchase", async () => {
    const report = await fetchUsage(input, answer(signedIn));
    expect(report).toMatchObject({ status: "available", planLabel: "Plus" });
    expect("balances" in report && report.balances).toEqual([
      { id: "plan", label: "Plan credit", remaining: 12.35, unit: "usd", resetsAt: "2030-01-03T04:00:00.000Z", tone: "ok" },
    ]);
  });
  it("shows purchased credit and marks used-up plan credit", async () => {
    const report = await fetchUsage(input, answer({ ...signedIn, planCredit: 0, boughtCredit: 5 }));
    expect("balances" in report && report.balances?.map((b) => [b.id, b.tone])).toEqual([["plan", "danger"], ["bought", "ok"]]);
  });
  it("says when Hermes is signed out", async () => {
    await expect(fetchUsage(input, answer({ signedIn: false, failed: false }))).rejects.toThrow("not signed in");
  });
  it("does not call a failed lookup an empty balance", async () => {
    await expect(fetchUsage(input, answer({ signedIn: true, failed: true }))).rejects.toThrow("did not return the account");
  });
  it("never repeats what the process printed", async () => {
    await expect(fetchUsage(input, async () => "token=abc")).rejects.toThrow(/^Hermes could not report the Nous balance$/);
  });
});

describe("discover", () => {
  it("finds Hermes' launcher on PATH, keeps logins in other homes apart, and nothing without one", async () => {
    const folder = mkdtempSync(join(tmpdir(), "hermes-"));
    expect(await discover({ PATH: folder })).toEqual([]);
    const launcher = join(folder, process.platform === "win32" ? "hermes.exe" : "hermes");
    writeFileSync(launcher, "", { mode: 0o755 });
    const [standard] = await discover({ PATH: folder });
    const [profile] = await discover({ PATH: folder, HERMES_HOME: "~/.hermes/profiles/work" });
    expect(standard).toEqual({ key: "default", provider: "hermes", input: { launcher } });
    expect(profile).toMatchObject({ input: { launcher, home: "~/.hermes/profiles/work" } });
    expect(profile?.key).not.toBe("default");
  });
});
