import transitions from "../../platform-ops/contracts/platform_contracts/transitions.json";
import type { RunStatus } from "./api/client";

// A Record over the generated status type: a status added or removed in the API fails the build.
export const STATUS_LABELS: Record<RunStatus, string> = {
  queued: "Sırada",
  running: "Çalışıyor",
  waiting_approval: "Onay bekliyor",
  waiting_input: "Girdi bekliyor",
  completed: "Tamamlandı",
  handed_off: "Devredildi",
  cancelled: "İptal edildi",
  frozen: "Durduruldu",
  rejected: "Reddedildi",
  failed: "Başarısız",
};

export function isTerminal(status: unknown): boolean {
  const next = (transitions as Record<string, string[]>)[String(status)];
  return next !== undefined && next.length === 0;
}
