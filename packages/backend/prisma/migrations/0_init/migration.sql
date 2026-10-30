-- CreateEnum
CREATE TYPE "Network" AS ENUM ('ethereum', 'polygon', 'arbitrum', 'base', 'tron');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('USDC', 'USDT', 'USD', 'BRL', 'EUR');

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('wallet', 'external', 'fee', 'fx', 'clearing');

-- CreateEnum
CREATE TYPE "PostingSide" AS ENUM ('debit', 'credit');

-- CreateEnum
CREATE TYPE "TxStatus" AS ENUM ('pending', 'processing', 'confirmed', 'failed', 'reversed');

-- CreateEnum
CREATE TYPE "TxDirection" AS ENUM ('inflow', 'outflow', 'internal');

-- CreateEnum
CREATE TYPE "ConversionStatus" AS ENUM ('created', 'quoted', 'processing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "ReconStatus" AS ENUM ('matched', 'divergent', 'unidentified', 'pending', 'duplicate');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('info', 'warning', 'critical');

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "currency" "Currency" NOT NULL,
    "normalSide" "PostingSide" NOT NULL,
    "walletId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wallet" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "network" "Network" NOT NULL,
    "asset" "Currency" NOT NULL,
    "monitored" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastSyncedAt" TIMESTAMP(3),

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "memo" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Posting" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "side" "PostingSide" NOT NULL,
    "currency" "Currency" NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Posting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "hash" TEXT,
    "asset" "Currency" NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "network" "Network" NOT NULL,
    "direction" "TxDirection" NOT NULL,
    "fromWalletId" TEXT,
    "toWalletId" TEXT,
    "status" "TxStatus" NOT NULL DEFAULT 'pending',
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL,
    "journalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalSnapshot" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "asset" "Currency" NOT NULL,
    "network" "Network" NOT NULL,
    "balanceMinor" BIGINT NOT NULL,
    "source" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LiquidityPolicy" (
    "id" TEXT NOT NULL,
    "asset" "Currency" NOT NULL,
    "network" "Network" NOT NULL,
    "minimumMinor" BIGINT NOT NULL,
    "warningBufferMinor" BIGINT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiquidityPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "severity" "Severity" NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "asset" "Currency",
    "network" "Network",
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationRun" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "linesTotal" INTEGER NOT NULL DEFAULT 0,
    "matched" INTEGER NOT NULL DEFAULT 0,
    "divergent" INTEGER NOT NULL DEFAULT 0,
    "unidentified" INTEGER NOT NULL DEFAULT 0,
    "pending" INTEGER NOT NULL DEFAULT 0,
    "duplicate" INTEGER NOT NULL DEFAULT 0,
    "totalAbsDiffMinorUsd" BIGINT NOT NULL DEFAULT 0,
    "externalSource" TEXT NOT NULL,

    CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconLine" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "walletId" TEXT,
    "walletLabel" TEXT NOT NULL,
    "asset" "Currency" NOT NULL,
    "network" "Network" NOT NULL,
    "internalMinor" BIGINT NOT NULL,
    "externalMinor" BIGINT NOT NULL,
    "differenceMinor" BIGINT NOT NULL,
    "status" "ReconStatus" NOT NULL,
    "note" TEXT,
    "lastSyncedAt" TIMESTAMP(3),

    CONSTRAINT "ReconLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversion" (
    "id" TEXT NOT NULL,
    "status" "ConversionStatus" NOT NULL DEFAULT 'created',
    "fromCurrency" "Currency" NOT NULL,
    "toCurrency" "Currency" NOT NULL,
    "fromAmountMinor" BIGINT NOT NULL,
    "referenceRate" TEXT NOT NULL,
    "spread" TEXT NOT NULL,
    "effectiveRate" TEXT NOT NULL,
    "feesMinor" BIGINT NOT NULL,
    "estimatedReceivedMinor" BIGINT NOT NULL,
    "provider" TEXT NOT NULL,
    "rateSource" TEXT NOT NULL,
    "rateAsOf" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "severity" "Severity" NOT NULL DEFAULT 'info',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyKey" (
    "key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "resultJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_walletId_key" ON "Account"("walletId");

-- CreateIndex
CREATE INDEX "Wallet_network_asset_idx" ON "Wallet"("network", "asset");

-- CreateIndex
CREATE UNIQUE INDEX "Wallet_address_network_asset_key" ON "Wallet"("address", "network", "asset");

-- CreateIndex
CREATE INDEX "Posting_accountId_idx" ON "Posting"("accountId");

-- CreateIndex
CREATE INDEX "Posting_entryId_idx" ON "Posting"("entryId");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_journalEntryId_key" ON "Transaction"("journalEntryId");

-- CreateIndex
CREATE INDEX "Transaction_status_idx" ON "Transaction"("status");

-- CreateIndex
CREATE INDEX "Transaction_asset_idx" ON "Transaction"("asset");

-- CreateIndex
CREATE INDEX "Transaction_network_idx" ON "Transaction"("network");

-- CreateIndex
CREATE INDEX "Transaction_occurredAt_idx" ON "Transaction"("occurredAt");

-- CreateIndex
CREATE INDEX "ExternalSnapshot_walletId_idx" ON "ExternalSnapshot"("walletId");

-- CreateIndex
CREATE UNIQUE INDEX "LiquidityPolicy_asset_network_key" ON "LiquidityPolicy"("asset", "network");

-- CreateIndex
CREATE INDEX "Alert_acknowledged_idx" ON "Alert"("acknowledged");

-- CreateIndex
CREATE INDEX "Alert_severity_idx" ON "Alert"("severity");

-- CreateIndex
CREATE INDEX "ReconLine_runId_idx" ON "ReconLine"("runId");

-- CreateIndex
CREATE INDEX "Conversion_status_idx" ON "Conversion"("status");

-- CreateIndex
CREATE INDEX "ActivityEvent_createdAt_idx" ON "ActivityEvent"("createdAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_category_idx" ON "ActivityEvent"("category");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Posting" ADD CONSTRAINT "Posting_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Posting" ADD CONSTRAINT "Posting_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalSnapshot" ADD CONSTRAINT "ExternalSnapshot_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconLine" ADD CONSTRAINT "ReconLine_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconLine" ADD CONSTRAINT "ReconLine_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

