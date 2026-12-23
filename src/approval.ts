import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import canonicalize from "canonicalize";
import type { ApiError } from "./api/client";
import { errorText } from "./logic";

/** sha256 of the RFC 8785 form. */
export const canonicalKey = (value: unknown): string =>
  bytesToHex(sha256(utf8ToBytes(canonicalize(value)!)));

/**
 * The same value platform_contracts.args_digest computes. Not WebCrypto: that exists only on
 * https and localhost.
 */
export const argsDigest = (tool: string, args: unknown): string =>
  `sha256:${canonicalKey({ args, tool })}`;

// Control, format (zero width, right-to-left override) and line separator characters.
const HIDDEN = /(?![\n\t])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/** Text as the approver must see it: a character that would not show is written out. */
export const visible = (text: string): string =>
  text.replace(
    HIDDEN,
    (c) => `⟨U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟩`,
  );

export function hasHidden(value: unknown): boolean {
  if (typeof value === "string") return value.search(HIDDEN) !== -1;
  if (typeof value !== "object" || value === null) return false;
  return Object.entries(value).some(([key, item]) => hasHidden(key) || hasHidden(item));
}

export interface Change {
  name: string;
  before: unknown;
  after: unknown;
}

function pairOf(key: string): [string, string] | null {
  if (key === "before") return ["after", ""];
  if (key === "old") return ["new", ""];
  if (key === "current") return ["proposed", ""];
  let match = /^(?:old|current)_(.+)$/.exec(key);
  if (match) return [`new_${match[1]}`, match[1]!];
  match = /^(.+)_before$/.exec(key);
  return match ? [`${match[1]}_after`, match[1]!] : null;
}

/** Before and after values that the arguments themselves carry, at any depth. */
export function findChanges(value: unknown, path: string[] = []): Change[] {
  if (typeof value !== "object" || value === null) return [];
  const fields = value as Record<string, unknown>;
  return Object.entries(fields).flatMap(([key, item]) => {
    const pair = pairOf(key);
    const own =
      pair && Object.hasOwn(fields, pair[0])
        ? [
            {
              name: [...path, pair[1]].filter(Boolean).join(" › "),
              before: item,
              after: fields[pair[0]],
            },
          ]
        : [];
    return [...own, ...findChanges(item, [...path, key])];
  });
}

export const isUnifiedDiff = (text: string): boolean =>
  /^(diff --git |--- [^\n]*\n\+\+\+ |@@ -\d)/.test(text);

export function timeLeft(expiresAt: string, now: number): string {
  const seconds = Math.ceil((Date.parse(expiresAt) - now) / 1000);
  if (seconds <= 0) return "Süresi doldu";
  if (seconds < 60) return `${seconds} sn`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} dk ${seconds % 60} sn`;
  return `${Math.floor(seconds / 3600)} sa ${Math.floor((seconds % 3600) / 60)} dk`;
}

export const APPROVAL_STATUS = {
  pending: "Bekliyor",
  approved: "Onaylandı",
  denied: "Reddedildi",
  expired: "Süresi doldu",
  used: "Onaylandı ve kullanıldı",
} as const;

const DECIDE_ERRORS: Record<string, string> = {
  self_approval:
    "Bu çalışmayı siz başlattınız, karar veremezsiniz. Başka bir onaylayan karar vermeli.",
  already_decided: "Kararınız kaydedilmedi: bu onay için daha önce karar verilmiş.",
  approval_expired: "Kararınız kaydedilmedi: onayın süresi dolmuş.",
};

export const decideErrorText = (error: ApiError): string =>
  DECIDE_ERRORS[error.code] ?? errorText(error);
