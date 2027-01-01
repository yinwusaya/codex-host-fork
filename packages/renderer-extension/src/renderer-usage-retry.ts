import type {
  AccountBalanceSnapshot,
  AccountCreditsSnapshot,
  ThreadUsageInspection,
  ThreadUsageSnapshot,
} from "@codexhost/shared-contracts";

const rendererUsageRefreshDelays = [250, 500, 1000, 2000, 4000, 8000] as const;

export function rendererUsageRefreshDelay(attempt: number): number {
  const index = Math.max(0, Math.min(Math.trunc(attempt), rendererUsageRefreshDelays.length - 1));
  return rendererUsageRefreshDelays[index] ?? rendererUsageRefreshDelays[0];
}

/** A missing snapshot gets one bounded backoff pass, regardless of its shape. */
export function canScheduleExternalThreadUsageRefresh(attempt: number): boolean {
  return attempt < rendererUsageRefreshDelays.length;
}

/** Empty notifications do not restart the bounded retry pass. */
export function hasExternalThreadUsageEvidence(
  update: Pick<ThreadUsageInspection, "usage" | "accountCredits" | "accountBalance">,
): boolean {
  // Account quota alone must not restart a Thread usage retry pass.
  return update.usage !== null;
}

/** Retry quota only when the Host confirms that this source supplies it. */
export function shouldRetryExternalThreadUsage(
  accountCreditsSupported: boolean,
  usage: ThreadUsageSnapshot | null,
  accountCredits: AccountCreditsSnapshot | null = null,
  accountBalance: AccountBalanceSnapshot | null = null,
): boolean {
  return (
    usage === null ||
    (accountCreditsSupported && accountCredits === null && accountBalance === null)
  );
}
