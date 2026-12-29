import {
  fetchLatestCnbRelease,
  fetchLatestGitHubManifestRelease,
  fetchLatestGitHubRelease,
  fetchLatestGitHubReleaseWithGitHubCli,
  fetchLatestNpmRelease,
  fetchLatestRelease,
  UPSTREAM_RELEASE_REPOSITORY,
  type CodexhostLatestRelease,
  type InstalledUpdateContext,
} from "@codexhost/update-manager";
import type { CreateHostUpdateCoordinatorOptions } from "./update-coordinator.js";

export const HOST_UPDATE_DISCOVERY_TIMEOUT_MS = 10_000;

export function createUpdateDiscovery(
  options: CreateHostUpdateCoordinatorOptions,
  now: () => number,
) {
  let lastEtag: string | null = null;
  let lastEtagRelease: CodexhostLatestRelease | null = null;
  const fetchLatest = async (
    context: InstalledUpdateContext,
    currentVersion?: string,
    signal?: AbortSignal,
  ): Promise<CodexhostLatestRelease> => {
    if (options.fetchLatest) return options.fetchLatest(signal);
    const { metadata } = context;
    if (metadata.repository && metadata.repository !== UPSTREAM_RELEASE_REPOSITORY) {
      const repository = metadata.repository ?? UPSTREAM_RELEASE_REPOSITORY;
      const timeoutSignal = AbortSignal.timeout(15_000);
      const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
      const authenticated = await fetchLatestGitHubReleaseWithGitHubCli({
        ...(options.environment ? { environment: options.environment } : {}),
        platform: options.platform ?? process.platform,
        repository,
        signal: requestSignal,
      });
      if (authenticated) return authenticated;
      const fetched = await fetchLatestGitHubRelease({
        repository,
        signal: requestSignal,
        ...(lastEtag && lastEtagRelease ? { etag: lastEtag, cachedRelease: lastEtagRelease } : {}),
        onEtag: (etag) => {
          lastEtag = etag;
        },
      });
      lastEtagRelease = fetched;
      return fetched;
    }
    return fetchLatestRelease({
      timeoutMs: HOST_UPDATE_DISCOVERY_TIMEOUT_MS,
      ...(signal ? { signal } : {}),
      ...(currentVersion ? { currentVersion } : {}),
      fetchGitHub: (githubSignal) => fetchLatestGitHubManifestRelease({ signal: githubSignal }),
      fetchCnb: (cnbSignal) => fetchLatestCnbRelease({ signal: cnbSignal }),
    });
  };

  /**
   * The stable version the npm registry advertises, when both formal release
   * discovery sources (GitHub and CNB) are unavailable. Only npm installations
   * can proceed without a formal Release; native ones still need it.
   */
  const npmFallbackRelease = async (
    context: InstalledUpdateContext,
    error: unknown,
    deadlineMs: number,
    signal?: AbortSignal,
  ): Promise<CodexhostLatestRelease> => {
    if (signal?.aborted) throw error;
    if (
      context.installation.kind !== "npm" ||
      (context.metadata.repository && context.metadata.repository !== UPSTREAM_RELEASE_REPOSITORY)
    ) {
      throw error;
    }
    const remainingMs = deadlineMs - now();
    if (remainingMs <= 0) throw error;
    const npm = context.installation.options;
    const fallback = await fetchLatestNpmRelease(
      npm.nodePath,
      npm.npmCliPath,
      undefined,
      remainingMs,
    );
    if (!fallback) throw error;
    return fallback;
  };

  return (
    context: InstalledUpdateContext,
    baselineVersion: string,
    signal?: AbortSignal,
  ): Promise<CodexhostLatestRelease> => {
    const deadlineMs = now() + HOST_UPDATE_DISCOVERY_TIMEOUT_MS;
    return fetchLatest(context, baselineVersion, signal).catch((error) =>
      npmFallbackRelease(context, error, deadlineMs, signal),
    );
  };
}
