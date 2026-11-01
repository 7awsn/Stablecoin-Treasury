/**
 * API routes. Thin controllers: validate input, call a service, return JSON.
 * All business logic lives in services/ and domain/.
 */

import { Router } from "express";
import { prisma } from "../db.js";
import { asyncHandler } from "./http.js";
import * as V from "./validation.js";
import {
  assetExposures,
  flowsSeries,
  networkDistribution,
  overviewMetrics,
  patrimonySeries,
} from "../services/treasury.js";
import {
  createWallet,
  deactivateWallet,
  getWallet,
  listWallets,
  updateWallet,
} from "../services/wallets.js";
import {
  createMovement,
  getTransaction,
  listTransactions,
  updateTransactionStatus,
} from "../services/transactions.js";
import { getLiquidityPositions, listPolicies, upsertPolicy } from "../services/liquidity.js";
import { acknowledgeAlert, listAlerts, refreshAlerts } from "../services/alerts.js";
import { getRun, listRuns, runReconciliation } from "../services/reconciliation.js";
import {
  advanceConversion,
  createConversion,
  getQuote,
  listConversions,
} from "../services/conversions.js";
import { listActivity } from "../services/activity.js";
import { marketDataService } from "../integrations/market.js";
import { readErc20Balance } from "../integrations/chain.js";

export const api = Router();

// --- Health ---------------------------------------------------------------
api.get(
  "/health",
  asyncHandler(async (_req, res) => {
    res.json({ status: "ok", time: new Date().toISOString() });
  }),
);

// --- Overview & Treasury --------------------------------------------------
api.get("/overview", asyncHandler(async (_req, res) => res.json(await overviewMetrics(prisma))));
api.get("/treasury/exposures", asyncHandler(async (_req, res) => res.json(await assetExposures(prisma))));
api.get(
  "/treasury/distribution/networks",
  asyncHandler(async (_req, res) => res.json(await networkDistribution(prisma))),
);
api.get(
  "/treasury/series/patrimony",
  asyncHandler(async (_req, res) => res.json(await patrimonySeries(prisma))),
);
api.get(
  "/treasury/series/flows",
  asyncHandler(async (_req, res) => res.json(await flowsSeries(prisma))),
);

// --- Wallets --------------------------------------------------------------
api.get("/wallets", asyncHandler(async (_req, res) => res.json(await listWallets(prisma))));
api.get(
  "/wallets/:id",
  asyncHandler(async (req, res) => {
    const wallet = await getWallet(prisma, (req.params.id as string));
    if (!wallet) return res.status(404).json({ error: { type: "NotFoundError", message: "wallet not found" } });
    return res.json(wallet);
  }),
);
api.post(
  "/wallets",
  asyncHandler(async (req, res) => {
    const input = V.createWalletSchema.parse(req.body);
    res.status(201).json(await createWallet(prisma, input));
  }),
);
api.patch(
  "/wallets/:id",
  asyncHandler(async (req, res) => {
    const patch = V.updateWalletSchema.parse(req.body);
    res.json(await updateWallet(prisma, (req.params.id as string), patch));
  }),
);
api.post(
  "/wallets/:id/deactivate",
  asyncHandler(async (req, res) => res.json(await deactivateWallet(prisma, (req.params.id as string)))),
);

// --- Transactions ---------------------------------------------------------
api.get(
  "/transactions",
  asyncHandler(async (req, res) => {
    const filter = V.txFilterSchema.parse(req.query);
    res.json(await listTransactions(prisma, filter));
  }),
);
api.get(
  "/transactions/:id",
  asyncHandler(async (req, res) => {
    const tx = await getTransaction(prisma, (req.params.id as string));
    if (!tx) return res.status(404).json({ error: { type: "NotFoundError", message: "transaction not found" } });
    return res.json(tx);
  }),
);
api.post(
  "/transactions",
  asyncHandler(async (req, res) => {
    const input = V.createMovementSchema.parse(req.body);
    const { transaction, replayed } = await createMovement(prisma, input);
    res.status(replayed ? 200 : 201).json({ transaction, replayed });
  }),
);
api.patch(
  "/transactions/:id/status",
  asyncHandler(async (req, res) => {
    const { status } = V.updateTxStatusSchema.parse(req.body);
    res.json(await updateTransactionStatus(prisma, (req.params.id as string), status));
  }),
);

// --- Liquidity ------------------------------------------------------------
api.get(
  "/liquidity/positions",
  asyncHandler(async (_req, res) => res.json(await getLiquidityPositions(prisma))),
);
api.get("/liquidity/policies", asyncHandler(async (_req, res) => res.json(await listPolicies(prisma))));
api.put(
  "/liquidity/policies",
  asyncHandler(async (req, res) => {
    const input = V.upsertPolicySchema.parse(req.body);
    res.json(await upsertPolicy(prisma, input));
  }),
);

// --- Alerts ---------------------------------------------------------------
api.get(
  "/alerts",
  asyncHandler(async (req, res) => {
    const acknowledged =
      req.query.acknowledged === undefined ? undefined : req.query.acknowledged === "true";
    res.json(await listAlerts(prisma, { acknowledged }));
  }),
);
api.post(
  "/alerts/refresh",
  asyncHandler(async (_req, res) => res.json({ active: await refreshAlerts(prisma) })),
);
api.post(
  "/alerts/:id/acknowledge",
  asyncHandler(async (req, res) => res.json(await acknowledgeAlert(prisma, (req.params.id as string)))),
);

// --- Reconciliation -------------------------------------------------------
api.get("/reconciliation/runs", asyncHandler(async (_req, res) => res.json(await listRuns(prisma))));
api.get(
  "/reconciliation/runs/:id",
  asyncHandler(async (req, res) => {
    const run = await getRun(prisma, (req.params.id as string));
    if (!run) return res.status(404).json({ error: { type: "NotFoundError", message: "run not found" } });
    return res.json(run);
  }),
);
api.post("/reconciliation/run", asyncHandler(async (_req, res) => res.json(await runReconciliation(prisma))));

// --- Conversions (on/off-ramp) --------------------------------------------
api.post(
  "/conversions/quote",
  asyncHandler(async (req, res) => {
    const input = V.quoteSchema.parse(req.body);
    res.json(await getQuote(input));
  }),
);
api.get("/conversions", asyncHandler(async (_req, res) => res.json(await listConversions(prisma))));
api.post(
  "/conversions",
  asyncHandler(async (req, res) => {
    const input = V.quoteSchema.parse(req.body);
    res.status(201).json(await createConversion(prisma, input));
  }),
);
api.post(
  "/conversions/:id/advance",
  asyncHandler(async (req, res) => {
    const { status } = V.advanceConversionSchema.parse(req.body);
    res.json(await advanceConversion(prisma, (req.params.id as string), status));
  }),
);

// --- Market data (Real Data Layer) ----------------------------------------
api.get(
  "/market/stablecoins",
  asyncHandler(async (_req, res) => res.json(await marketDataService.getAll())),
);

// --- On-chain balance read (real RPC) -------------------------------------
api.get(
  "/chain/balance",
  asyncHandler(async (req, res) => {
    const { network, asset, address } = V.chainBalanceQuerySchema.parse(req.query);
    const result = await readErc20Balance(network, asset, address);
    res.json({
      network: result.network,
      asset: result.asset,
      address: result.address,
      balance: result.balance.toDTO(),
      provenance: { kind: "real", source: result.source, asOf: result.observedAt },
    });
  }),
);

// --- Activity log ---------------------------------------------------------
api.get(
  "/activity",
  asyncHandler(async (req, res) => {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    res.json(await listActivity(prisma, { category, limit }));
  }),
);
