import { createApp } from "@/app";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import { ensureWorkforceRoles } from "@/services/workforceRole.service";
import { initSocketIO } from "@/lib/socket";
import { createServer } from "http";

async function bootstrap() {
  await ensureWorkforceRoles();

  const app = createApp();

  // Socket.IO integration — attach to the same HTTP server as Express
  const httpServer = createServer(app);
  initSocketIO(httpServer);

  httpServer.listen(env.port, () => {
    logger.info(`Sanata API + Socket.IO listening on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  logger.error("Failed to start server", err);
  process.exit(1);
});
