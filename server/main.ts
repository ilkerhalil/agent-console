import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig(process.env);
const server = createApp(config, fileURLToPath(new URL("../dist", import.meta.url)));
server.listen(config.port, () => console.log(`agent-console on :${config.port}`));
process.on("SIGTERM", () => {
  server.close();
  server.closeAllConnections();
});
