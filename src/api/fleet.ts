import { query, request } from "./client";
import type { components } from "./schema";

export type FleetAgent = Required<components["schemas"]["FleetAgent"]>;
export type Fleet = Omit<components["schemas"]["Fleet"], "agents"> & { agents: FleetAgent[] };

export type VersionLine = components["schemas"]["VersionLine"];
export type Versions = components["schemas"]["Versions"];

export const getVersions = (agent: string): Promise<Versions> =>
  request(`/api/v1/fleet/${encodeURIComponent(agent)}/versions`);

export const getFleet = (since: string): Promise<Fleet> =>
  request(`/api/v1/fleet${query({ since })}`);
