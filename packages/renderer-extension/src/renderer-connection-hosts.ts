export function isListedConnectionHost(hostId: string): boolean {
  return hostId !== "durable" && !hostId.startsWith("env_e_");
}

export function refreshConnectionHosts(
  hostIds: Iterable<string>,
  refreshHost: (hostId: string) => Promise<void>,
  pendingHost?: (hostId: string) => Promise<void> | undefined,
): Promise<void> {
  return Promise.all(
    [...hostIds].map(async (hostId) => {
      // Mutation readback must not reuse an observation started before the mutation.
      // Drain it even if it failed; the new inspection owns the resulting status.
      if (pendingHost) await pendingHost(hostId)?.catch(() => undefined);
      await refreshHost(hostId);
    }),
  ).then(() => undefined);
}
