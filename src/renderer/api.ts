import type { KeraApi } from "../shared/types";
export const kera = (window as unknown as { kera: KeraApi }).kera;
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
