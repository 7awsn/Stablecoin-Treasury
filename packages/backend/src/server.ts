import { createApp } from "./app.js";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { prisma } from "./db.js";

const app = createApp();

const server = app.listen(config.port, () => {
  logger.info(`Stablecoin Treasury API listening on http://localhost:${config.port}`);
  logger.info(`API docs at http://localhost:${config.port}/docs`);
});

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
