import type { RunEvent } from "../../platform-ops/contracts/typescript";
import type { ApiError, Run } from "./api/client";

export const RUN_LIMIT = 200;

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
  version: string;
  from: string;
  to: string;
}

/** platform-api filters by agent and status only; these apply to the runs already fetched. */
export function filterRuns(runs: Run[], { version, from, to }: RunFilter): Run[] {
  const start = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
  const end = to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity;
  return runs.filter((run) => {
    const created = Date.parse(run.created_at);
    return (!version || run.version === version) && created >= start && created <= end;
  });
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
