import type { RunEvent } from "../../platform-ops/contracts/typescript";
import type { ApiError, Run } from "./api/client";

export const RUN_LIMIT = 200;
export const PAGE_SIZE = 50;

export function formatTime(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString("tr-TR") : "—";
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = Math.round(ms / 100) / 10;
  if (seconds < 60) return `${seconds.toLocaleString("tr-TR")} sn`;
  return `${Math.floor(seconds / 60)} dk ${Math.round(seconds % 60)} sn`;
}

export function runDuration(run: Run, now = Date.now()): string {
  if (!run.started_at) return "—";
  const end = run.finished_at ? Date.parse(run.finished_at) : now;
  return formatDuration(end - Date.parse(run.started_at));
}

export interface RunFilter {
  agent: string;
  status: string;
  version: string;
  from: string;
  to: string;
}

/** The dates are whole local days; platform-api takes [created_from, created_to). */
export function runsQuery({ from, to, ...rest }: RunFilter) {
  const midnight = (day: string, after = 0): string | undefined => {
    if (!day) return undefined;
    const date = new Date(`${day}T00:00:00`);
    date.setDate(date.getDate() + after);
    return date.toISOString();
  };
  return { ...rest, created_from: midnight(from), created_to: midnight(to, 1), limit: PAGE_SIZE };
}

/** Runs frozen now that were not frozen before the button was pressed. */
export function countCut(before: Run[], after: Run[]): number {
  const known = new Set(before.map((run) => run.run_id));
  return after.filter((run) => !known.has(run.run_id)).length;
}

export interface Step {
  key: string;
  ts: string;
  name: string;
  status: string | null;
  durationMs: number | null;
  summary: string | null;
  ref: string | null;
}

interface EventData {
  step?: number;
  tool?: string;
  name?: string;
  status?: string;
  duration_ms?: number;
  summary?: string;
  ref?: string;
}

/** step_started and step_finished of one step become one row; status and heartbeats are not steps. */
export function toSteps(events: RunEvent[]): Step[] {
  const steps = new Map<string, Step>();
  for (const event of events) {
    const data = event.data as EventData;
    const approval = event.type === "approval_required";
    if (!approval && !event.type.startsWith("step_")) continue;
    const key = data.step !== undefined && !approval ? `step-${data.step}` : `seq-${event.seq}`;
    const step = steps.get(key) ?? {
      key,
      ts: event.ts,
      name: "",
      status: null,
      durationMs: null,
      summary: null,
      ref: null,
    };
    step.name = data.tool ?? step.name ?? "";
    step.name ||= data.name ?? (approval ? "onay" : "adım");
    if (approval) step.status = "approval_required";
    else if (event.type === "step_finished") step.status = data.status ?? "finished";
    step.durationMs = data.duration_ms ?? step.durationMs;
    step.summary = data.summary ?? step.summary;
    step.ref = data.ref ?? step.ref;
    steps.set(key, step);
  }
  return [...steps.values()];
}

const STEP_STATUS: Record<string, string> = {
  ok: "başarılı",
  error: "hata",
  denied: "reddedildi",
  approval_required: "onay gerekli",
  finished: "bitti",
};

export const stepStatusText = (status: string): string => STEP_STATUS[status] ?? status;

const BY_CODE: Record<string, string> = {
  forbidden: "Bu işlem için yetkiniz yok.",
  caller_not_allowed: "Bu agent'ı çağırma yetkiniz yok.",
  bad_origin: "İstek başka bir adresten geldiği için reddedildi.",
  agent_not_found: "Agent bulunamadı.",
  run_not_found: "Çalışma bulunamadı.",
  illegal_transition: "Çalışma bu durumdayken işlem yapılamaz.",
  already_frozen: "Agent zaten durdurulmuş.",
  not_frozen: "Agent durdurulmuş değil.",
  second_approver_required: "Yeniden açmak iki kişi gerektirir.",
  self_approval: "İsteği açan kişi onaylayamaz. Başka bir güvenlik yetkilisi onaylamalı.",
  unfreeze_request_not_found: "Açma isteği bulunamadı.",
  unfreeze_request_not_pending: "Açma isteği artık beklemede değil.",
  unfreeze_request_expired: "Açma isteğinin süresi doldu. Yeniden isteyin.",
  agent_frozen: "Agent durdurulmuş.",
  docket_unavailable: "docket'e ulaşılamıyor, durum bilinmiyor. İşlem reddedildi.",
  database_unavailable: "Veritabanına ulaşılamıyor, durum bilinmiyor.",
  api_unavailable: "platform-api'ye ulaşılamıyor.",
  content_store_unavailable: "İçerik deposuna ulaşılamıyor.",
  original_text: "Soru, araç verisi, cevap ya da denetim hâlâ çalışmadaki özgün metni taşıyor.",
  not_confirmed: "Uydurma veri onayı gerekir.",
  expected_answer_required: "Beklenen cevabı yazın.",
  check_required: "En az bir denetim yazın.",
  invalid_check: "Denetimlerden biri geçersiz.",
  checks_yaml_unsupported: "Bu agent'ın checks.yaml dosyasına buradan ekleme yapılamıyor.",
  case_exists: "Bu çalışma zaten test durumu olarak eklenmiş.",
  no_test_case: "Bu çalışmadan test durumu çıkarılamıyor.",
  path_not_allowed: "Bu dosya konsoldan değiştirilemez.",
  invalid_agent_yaml: "agent.yaml geçersiz: agent adı ve kiracı doğru olmalı.",
  agent_yaml_required: "Yeni agent için agent.yaml gerekir.",
  file_too_large: "Dosya çok büyük.",
  idempotency_conflict: "Aynı istek farklı içerikle daha önce gönderilmiş.",
  catalog_unavailable: "Katalog deposuna ulaşılamıyor.",
  catalog_not_configured: "Katalog deposu ayarlanmamış.",
  console_unavailable: "Konsol sunucusuna ulaşılamıyor.",
  identity_provider_unavailable: "Kurum giriş servisine ulaşılamıyor.",
  session_expired: "Oturum bitti. Yeniden giriş yapın.",
  unexpected_response: "Sunucu beklenmeyen bir yanıt verdi.",
};

const BY_STATUS: Record<number, string> = {
  403: "Bu işlem için yetkiniz yok.",
  404: "Kayıt bulunamadı.",
  409: "İstek, kaydın şu anki durumuyla çelişiyor.",
  423: "Agent durdurulmuş.",
  503: "Servis durumu bilinmiyor. İşlem reddedildi.",
};

export function errorText(error: ApiError): string {
  return BY_CODE[error.code] ?? BY_STATUS[error.status] ?? "İstek başarısız oldu.";
}
