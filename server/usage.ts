import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { hashAccountKey, type UsageAccount, type UsageBalance, type UsageReport } from "@getpaseo/plugin/server/usage";
import { z } from "zod";

type Env = Record<string, string | undefined>;

export const inputSchema = z.object({ launcher: z.string().min(1), home: z.string().optional() }).strict();
export type UsageInput = z.infer<typeof inputSchema>;

// Runs inside Hermes. Hermes owns the login and renews it;
// only the figures below leave that process, never a token or an account identity.
const READ_BALANCE = `
import json
from hermes_cli.nous_account import get_nous_portal_account_info

info = get_nous_portal_account_info(force_fresh=True)
plan = info.subscription
access = info.paid_service_access_info
print(json.dumps({
    "signedIn": bool(info.logged_in),
    "failed": bool(info.error),
    "plan": plan.plan if plan else None,
    "planCredit": plan.credits_remaining if plan else None,
    "boughtCredit": access.purchased_credits_remaining if access else None,
    "periodEnd": plan.current_period_end if plan else None,
}))
`;

const balanceSchema = z.object({
  signedIn: z.boolean(),
  failed: z.boolean(),
  plan: z.string().nullish(),
  planCredit: z.number().finite().nullish(),
  boughtCredit: z.number().finite().nullish(),
  periodEnd: z.string().nullish(),
});

export type ReadBalance = (input: UsageInput) => Promise<string>;

// Hermes' launcher picks the right Python environment and profile for every kind of install.
// timeit is the standard-library module that runs code given as an argument, here exactly once.
const readBalance: ReadBalance = async ({ launcher, home }) => {
  const { stdout } = await promisify(execFile)(launcher, ["--run-module", "timeit", "-n", "1", "-r", "1", READ_BALANCE], {
    timeout: 30_000,
    windowsHide: true,
    env: { ...process.env, ...(home ? { HERMES_HOME: home } : {}) },
  });
  return stdout;
};

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function discover(env: Env): Promise<UsageAccount[]> {
  const name = process.platform === "win32" ? "hermes.exe" : "hermes";
  const folders = (env.PATH ?? env.Path ?? process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const launcher = folders.map((folder) => join(folder, name)).find(isExecutable);
  if (!launcher) return [];
  const home = env.HERMES_HOME?.trim() || undefined;
  return [{ key: home ? hashAccountKey(`hermes:${home}`) : "default", provider: "hermes", input: home ? { launcher, home } : { launcher } }];
}

function credit(id: string, label: string, amount: number, resetsAt: string | null): UsageBalance {
  const remaining = Math.round(amount * 100) / 100;
  return { id, label, remaining, unit: "usd", resetsAt, tone: remaining > 0 ? "ok" : "danger" };
}

export async function fetchUsage(input: UsageInput, read: ReadBalance = readBalance): Promise<UsageReport> {
  let balance: z.infer<typeof balanceSchema>;
  try {
    // Hermes may print notices before the answer, and timeit prints its timing after it.
    const lines = (await read(input)).split("\n");
    balance = balanceSchema.parse(JSON.parse(lines.filter((line) => line.startsWith("{")).at(-1) ?? ""));
  } catch {
    // The process output is not repeated: it could hold account details.
    throw new Error("Hermes could not report the Nous balance");
  }
  if (!balance.signedIn) throw new Error("Hermes is not signed in to Nous Portal");
  if (balance.failed) throw new Error("Nous Portal did not return the account. Run `hermes portal info` to check the login");

  const end = balance.periodEnd ? new Date(balance.periodEnd) : null;
  const resetsAt = end && Number.isFinite(end.getTime()) ? end.toISOString() : null;
  const balances: UsageBalance[] = [];
  if (balance.planCredit != null) balances.push(credit("plan", "Plan credit", balance.planCredit, resetsAt));
  if (balance.boughtCredit) balances.push(credit("bought", "Purchased credit", balance.boughtCredit, null));
  if (balances.length === 0) throw new Error("Nous Portal returned no credit balance");
  return { status: "available", planLabel: balance.plan ?? undefined, windows: [], balances, details: [] };
}
