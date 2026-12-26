import type { ModelOption, Use } from "./types";

/** The short, hand-picked list. To offer another model, add it here. Sizes are the larger published download size. */
export const MODELS: ModelOption[] = [
  { name: "qwen3.5:2b", label: "Qwen3.5 2B", sizeGB: 3.1, minMemGB: 0, about: "Lightest. For Macs with little memory." },
  { name: "qwen3.5:4b", label: "Qwen3.5 4B", sizeGB: 4.0, minMemGB: 8, about: "Good for everyday questions, writing and shorter documents." },
  { name: "qwen3.5:9b", label: "Qwen3.5 9B", sizeGB: 7.6, minMemGB: 16, about: "Most careful of the three, better with long documents. Slower." },
];
/** Space left on the disk after a download, so the Mac keeps working normally. */
export const DISK_MARGIN_GB = 5;

export const modelLabel = (name: string) => MODELS.find((m) => m.name === name)?.label ?? name;

export function recommend(memGB: number, freeGB: number, uses: Use[]): { model: ModelOption; reason: string; fits: boolean } {
  let i = memGB < 8 ? 0 : memGB >= 16 && uses.includes("documents") ? 2 : 1;
  const wanted = i;
  const fitsDisk = (k: number) => MODELS[k].sizeGB + DISK_MARGIN_GB <= freeGB;
  while (i > 0 && !fitsDisk(i)) i--;
  const model = MODELS[i];
  const reason =
    i < wanted ? `A smaller model, because your Mac has ${Math.floor(freeGB)} GB of free disk space.`
    : i === 0 ? `Your Mac has ${memGB} GB of memory, so the lightest model will run best.`
    : i === 2 ? `Your Mac has ${memGB} GB of memory, enough for the model that handles long documents best.`
    : uses.includes("documents") ? `The best fit for documents on a Mac with ${memGB} GB of memory.`
    : `Quick and capable enough for everyday use on a Mac with ${memGB} GB of memory.`;
  return { model, reason, fits: fitsDisk(i) };
}
