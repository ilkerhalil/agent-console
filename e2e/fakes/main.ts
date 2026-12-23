import { startExternals } from "./externals.ts";
import { startOidc } from "./oidc.ts";
import { startDocket, startRuntime } from "./platform.ts";

const host = process.env.FAKES_HOST ?? "127.0.0.1";
await startOidc(9000, host, Number(process.env.TOKEN_TTL ?? 300));
await startDocket(9001);
await startRuntime(9002);
await startExternals(9004);
console.log(`fakes ready: OIDC http://${host}:9000, docket :9001, runtime-controller :9002, externals :9004`);
process.on("SIGTERM", () => process.exit(0));
