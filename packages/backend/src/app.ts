/**
 * Express application assembly. BigInt-safe JSON, CORS, request logging,
 * routes, Swagger UI, and a single error handler.
 */

import express from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { api } from "./api/routes.js";
import { errorMiddleware } from "./api/http.js";
import { openapiDocument } from "./api/openapi.js";

export function createApp() {
  const app = express();

  // BigInt values never reach the wire as numbers (Money serializes to
  // strings), but guard JSON.stringify globally just in case.
  (BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
    return this.toString();
  };

  app.use(cors({ origin: config.corsOrigins.length ? config.corsOrigins : true }));
  app.use(express.json());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/api/health" } }));

  app.get("/openapi.json", (_req, res) => res.json(openapiDocument));
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapiDocument as unknown as object));

  app.use("/api", api);

  app.use(errorMiddleware);
  return app;
}
