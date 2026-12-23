import type { ApiError } from "./api/client";
import type { FlowRun } from "./api/flows";
import { errorText } from "./logic";

export const FLOW_STATUS: Record<FlowRun["status"], string> = {
  running: "Çalışıyor",
  waiting_person: "Kişi bekliyor",
  completed: "Tamamlandı",
  failed: "Başarısız",
  rejected: "Reddedildi",
  cancelled: "İptal edildi",
  frozen: "Durduruldu",
};

export const STEP_STATUS: Record<string, string> = {
  running: "Çalışıyor",
  waiting_person: "Kişi bekliyor",
  completed: "Tamamlandı",
  approved: "Onaylandı",
  failed: "Başarısız",
  ignored: "Hata yok sayıldı",
  skipped: "Atlandı",
  cancelled: "İptal edildi",
};

export const STEP_REASON: Record<string, string> = {
  loop_limit: "Tekrar sınırına ulaşıldı; devam edilsin mi?",
};

const DECIDE_ERRORS: Record<string, string> = {
  self_approval: "Bu akışı siz başlattınız, karar veremezsiniz. Başka bir onaylayan karar vermeli.",
  not_waiting: "Kararınız kaydedilmedi: bu adım artık karar beklemiyor.",
};

export const flowErrorText = (error: ApiError): string =>
  DECIDE_ERRORS[error.code] ?? errorText(error);
