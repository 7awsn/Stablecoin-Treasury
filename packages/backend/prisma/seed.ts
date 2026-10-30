/**
 * Demo seed — a coherent ~$1.0M stablecoin treasury.
 *
 * The seed does not hand-write balances. It posts the same balanced journal
 * entries the production code would, through the tested domain builders, then
 * derives balances, runs the real reconciliation engine and the real liquidity
 * assessment, and persists the results. If the domain says the books are
 * unbalanced, the seed throws — so the demo data can never drift out of sync
 * with the financial rules.
 */

import { PrismaClient } from "@prisma/client";
import type { CurrencyCode as Currency, Network } from "@treasury/shared";
import { Money } from "../src/domain/money.js";
import { Ledger, type Account as DomainAccount } from "../src/domain/ledger.js";
import { deposit, withdrawal, transfer } from "../src/domain/movements.js";
import { reconcile, type ExternalSnapshot, type InternalPosition } from "../src/domain/reconciliation.js";
import {
  assessLiquidity,
  detectConcentration,
  liquidityAlerts,
  type LiquidityPolicy,
  type LiquidityPositionInput,
} from "../src/domain/liquidity.js";
import { quoteConversion } from "../src/domain/conversion.js";
import { simulated } from "@treasury/shared";

const prisma = new PrismaClient();

const DAY = 86_400_000;
const NOW = Date.now();
const day = (n: number) => new Date(NOW - n * DAY);

// --- Wallet definitions ----------------------------------------------------

interface WalletDef {
  key: string;
  label: string;
  address: string;
  network: Network;
  asset: Currency;
  monitored: boolean;
}

const wallets: WalletDef[] = [
  { key: "eth-usdc", label: "Treasury · Ethereum (USDC)", address: "0x3F1a9C2b7E0d4A6f8B1C5d2E3a4B6c7D8e9F0a1B", network: "ethereum", asset: "USDC", monitored: true },
  { key: "poly-usdc", label: "Treasury · Polygon (USDC)", address: "0x7A2b3C4d5E6f7A8b9C0d1E2f3A4b5C6d7E8f9A0b", network: "polygon", asset: "USDC", monitored: true },
  { key: "base-usdc", label: "Treasury · Base (USDC)", address: "0x9C0d1E2f3A4b5C6d7E8f9A0b1C2d3E4f5A6b7C8d", network: "base", asset: "USDC", monitored: true },
  { key: "arb-usdc", label: "Treasury · Arbitrum (USDC)", address: "0x1E2f3A4b5C6d7E8f9A0b1C2d3E4f5A6b7C8d9E0f", network: "arbitrum", asset: "USDC", monitored: true },
  { key: "eth-usdt", label: "Treasury · Ethereum (USDT)", address: "0x5C6d7E8f9A0b1C2d3E4f5A6b7C8d9E0f1A2b3C4d", network: "ethereum", asset: "USDT", monitored: true },
  { key: "tron-usdt", label: "Treasury · Tron (USDT)", address: "TQmX9rK4pV2nL8sJ3hF6dW1cB7gY5uN0eZ", network: "tron", asset: "USDT", monitored: true },
  // An address observed on-chain that we do NOT track internally. Produces an
  // "unidentified" reconciliation line.
  { key: "unknown-usdt", label: "Unmonitored · Tron (USDT)", address: "TUnK9owN4ddr3ssF0rrEc0nc1l1at10nDemo00", network: "tron", asset: "USDT", monitored: false },
];

// --- Movement script (chronological) --------------------------------------
// Each item is a balanced treasury movement. Confirmed/processing/pending
// movements hit the ledger; failed/reversed movements are recorded as history
// but do not change settled balances.

type MovementKind = "deposit" | "withdrawal" | "transfer";
interface MovementDef {
  id: string;
  kind: MovementKind;
  walletKey: string;
  counterWalletKey?: string; // for transfers
  asset: Currency;
  network: Network;
  amount: string;
  status: "confirmed" | "processing" | "pending" | "failed" | "reversed";
  occurredAt: Date;
  hash: string | null;
  posts: boolean; // whether it affects the ledger
}

const hex = (seed: string) => "0x" + seed.padEnd(64, "0").slice(0, 64);
const tronHash = (seed: string) => seed.padEnd(64, "0").slice(0, 64);

const movements: MovementDef[] = [
  { id: "mv-01", kind: "deposit", walletKey: "eth-usdc", asset: "USDC", network: "ethereum", amount: "250000", status: "confirmed", occurredAt: day(90), hash: hex("a1b2c3d4e5f6"), posts: true },
  { id: "mv-02", kind: "deposit", walletKey: "poly-usdc", asset: "USDC", network: "polygon", amount: "240000", status: "confirmed", occurredAt: day(90), hash: hex("b2c3d4e5f6a1"), posts: true },
  { id: "mv-03", kind: "deposit", walletKey: "eth-usdt", asset: "USDT", network: "ethereum", amount: "160000", status: "confirmed", occurredAt: day(88), hash: hex("c3d4e5f6a1b2"), posts: true },
  { id: "mv-04", kind: "deposit", walletKey: "base-usdc", asset: "USDC", network: "base", amount: "100000", status: "confirmed", occurredAt: day(85), hash: hex("d4e5f6a1b2c3"), posts: true },
  { id: "mv-05", kind: "deposit", walletKey: "arb-usdc", asset: "USDC", network: "arbitrum", amount: "110000", status: "confirmed", occurredAt: day(80), hash: hex("e5f6a1b2c3d4"), posts: true },
  { id: "mv-06", kind: "deposit", walletKey: "tron-usdt", asset: "USDT", network: "tron", amount: "90000", status: "confirmed", occurredAt: day(70), hash: tronHash("f6a1b2c3d4e5"), posts: true },
  { id: "mv-07", kind: "deposit", walletKey: "eth-usdc", asset: "USDC", network: "ethereum", amount: "90000", status: "confirmed", occurredAt: day(40), hash: hex("1122334455aa"), posts: true },
  { id: "mv-08", kind: "withdrawal", walletKey: "poly-usdc", asset: "USDC", network: "polygon", amount: "40000", status: "confirmed", occurredAt: day(35), hash: hex("2233445566bb"), posts: true },
  { id: "mv-09", kind: "transfer", walletKey: "eth-usdc", counterWalletKey: "arb-usdc", asset: "USDC", network: "arbitrum", amount: "40000", status: "confirmed", occurredAt: day(30), hash: hex("3344556677cc"), posts: true },
  { id: "mv-10", kind: "deposit", walletKey: "base-usdc", asset: "USDC", network: "base", amount: "40000", status: "processing", occurredAt: day(2), hash: hex("4455667788dd"), posts: true },
  { id: "mv-11", kind: "deposit", walletKey: "arb-usdc", asset: "USDC", network: "arbitrum", amount: "10000", status: "pending", occurredAt: day(1), hash: null, posts: true },
  { id: "mv-12", kind: "withdrawal", walletKey: "eth-usdt", asset: "USDT", network: "ethereum", amount: "15000", status: "failed", occurredAt: day(10), hash: hex("5566778899ee"), posts: false },
  { id: "mv-13", kind: "deposit", walletKey: "eth-usdc", asset: "USDC", network: "ethereum", amount: "5000", status: "reversed", occurredAt: day(20), hash: hex("66778899aaff"), posts: false },
];

// --- External snapshots (simulated chain observations) ---------------------
// Crafted to exercise every reconciliation outcome.
interface SnapshotDef {
  walletKey: string;
  asset: Currency;
  network: Network;
  balance: string;
}
const snapshots: SnapshotDef[] = [
  { walletKey: "eth-usdc", asset: "USDC", network: "ethereum", balance: "300000" }, // matched
  { walletKey: "poly-usdc", asset: "USDC", network: "polygon", balance: "200000" }, // duplicate (x2)
  { walletKey: "poly-usdc", asset: "USDC", network: "polygon", balance: "200000" },
  { walletKey: "base-usdc", asset: "USDC", network: "base", balance: "100000" }, // pending (==in-transit 40k)
  { walletKey: "arb-usdc", asset: "USDC", network: "arbitrum", balance: "150000" }, // pending (==in-transit 10k)
  { walletKey: "eth-usdt", asset: "USDT", network: "ethereum", balance: "158500" }, // divergent (1.5k short)
  // tron-usdt intentionally omitted -> "awaiting external snapshot"
  { walletKey: "unknown-usdt", asset: "USDT", network: "tron", balance: "25000" }, // unidentified
];

// --- Liquidity policies ----------------------------------------------------
interface PolicyDef {
  asset: Currency;
  network: Network;
  minimum: string;
  warningBuffer: string;
}
const policies: PolicyDef[] = [
  { asset: "USDC", network: "ethereum", minimum: "100000", warningBuffer: "50000" }, // healthy
  { asset: "USDC", network: "polygon", minimum: "150000", warningBuffer: "60000" }, // warning
  { asset: "USDC", network: "base", minimum: "120000", warningBuffer: "30000" }, // breach
  { asset: "USDC", network: "arbitrum", minimum: "60000", warningBuffer: "20000" }, // healthy
  { asset: "USDT", network: "ethereum", minimum: "100000", warningBuffer: "40000" }, // healthy
  { asset: "USDT", network: "tron", minimum: "80000", warningBuffer: "20000" }, // warning
];

async function main() {
  console.log("Resetting tables...");
  await prisma.$transaction([
    prisma.activityEvent.deleteMany(),
    prisma.reconLine.deleteMany(),
    prisma.reconciliationRun.deleteMany(),
    prisma.conversion.deleteMany(),
    prisma.alert.deleteMany(),
    prisma.liquidityPolicy.deleteMany(),
    prisma.externalSnapshot.deleteMany(),
    prisma.transaction.deleteMany(),
    prisma.posting.deleteMany(),
    prisma.journalEntry.deleteMany(),
    prisma.account.deleteMany(),
    prisma.wallet.deleteMany(),
    prisma.idempotencyKey.deleteMany(),
  ]);

  // 1) Wallets + their ledger accounts.
  console.log("Creating wallets and accounts...");
  const walletIdByKey = new Map<string, string>();
  const accountIdByKey = new Map<string, string>();
  for (const w of wallets) {
    const wallet = await prisma.wallet.create({
      data: {
        label: w.label,
        address: w.address,
        network: w.network,
        asset: w.asset,
        monitored: w.monitored,
        lastSyncedAt: day(0),
      },
    });
    walletIdByKey.set(w.key, wallet.id);
    if (w.monitored) {
      const account = await prisma.account.create({
        data: {
          name: w.label,
          type: "wallet",
          currency: w.asset,
          normalSide: "debit",
          walletId: wallet.id,
        },
      });
      accountIdByKey.set(w.key, account.id);
    }
  }

  // External + clearing accounts (one per currency actually used).
  const externalAccountId = new Map<Currency, string>();
  for (const cur of ["USDC", "USDT"] as Currency[]) {
    const acc = await prisma.account.create({
      data: { name: `External World (${cur})`, type: "external", currency: cur, normalSide: "credit" },
    });
    externalAccountId.set(cur, acc.id);
  }

  // 2) Build a domain ledger in parallel to guarantee balance, then persist.
  console.log("Posting journal entries through the domain ledger...");
  const ledger = new Ledger();
  const domainAccounts = new Map<string, DomainAccount>();
  for (const w of wallets) {
    if (!w.monitored) continue;
    domainAccounts.set(
      w.key,
      ledger.registerAccount({
        id: accountIdByKey.get(w.key)!,
        name: w.label,
        type: "wallet",
        currency: w.asset,
        normalSide: "debit",
      }),
    );
  }
  const externalDomain = new Map<Currency, DomainAccount>();
  for (const cur of ["USDC", "USDT"] as Currency[]) {
    externalDomain.set(
      cur,
      ledger.registerAccount({
        id: externalAccountId.get(cur)!,
        name: `External World (${cur})`,
        type: "external",
        currency: cur,
        normalSide: "credit",
      }),
    );
  }

  const journalIdByMovement = new Map<string, string>();
  for (const m of movements) {
    if (!m.posts) continue;
    const amount = Money.of(m.asset, m.amount);
    const meta = { id: m.id, reference: m.id.toUpperCase(), memo: `${m.kind} ${m.amount} ${m.asset}`, occurredAt: m.occurredAt };
    let entry;
    if (m.kind === "deposit") {
      entry = deposit(domainAccounts.get(m.walletKey)!, externalDomain.get(m.asset)!, amount, meta);
    } else if (m.kind === "withdrawal") {
      entry = withdrawal(domainAccounts.get(m.walletKey)!, externalDomain.get(m.asset)!, amount, meta);
    } else {
      entry = transfer(domainAccounts.get(m.walletKey)!, domainAccounts.get(m.counterWalletKey!)!, amount, meta);
    }
    ledger.post(entry);

    // Persist the journal entry and its postings.
    const created = await prisma.journalEntry.create({
      data: {
        reference: entry.reference,
        memo: entry.memo,
        occurredAt: entry.occurredAt,
        postings: {
          create: entry.postings.map((p) => ({
            accountId: p.accountId,
            side: p.side,
            currency: p.amount.currency,
            amountMinor: p.amount.minor,
          })),
        },
      },
    });
    journalIdByMovement.set(m.id, created.id);
  }
  ledger.assertGloballyBalanced();
  console.log("Ledger is globally balanced ✔");

  // 3) Transactions (records with provenance + explorer links).
  console.log("Creating transactions...");
  for (const m of movements) {
    const direction = m.kind === "transfer" ? "internal" : m.kind === "deposit" ? "inflow" : "outflow";
    await prisma.transaction.create({
      data: {
        hash: m.hash,
        asset: m.asset,
        amountMinor: Money.of(m.asset, m.amount).minor,
        network: m.network,
        direction,
        fromWalletId:
          m.kind === "withdrawal" || m.kind === "transfer" ? walletIdByKey.get(m.walletKey) ?? null : null,
        toWalletId:
          m.kind === "deposit" ? walletIdByKey.get(m.walletKey) ?? null : m.kind === "transfer" ? walletIdByKey.get(m.counterWalletKey!) ?? null : null,
        status: m.status,
        occurredAt: m.occurredAt,
        sourceKind: "simulated",
        sourceName: "Simulation Engine",
        journalEntryId: m.posts ? journalIdByMovement.get(m.id) ?? null : null,
      },
    });
  }

  // 4) External snapshots.
  console.log("Creating external snapshots...");
  for (const s of snapshots) {
    await prisma.externalSnapshot.create({
      data: {
        walletId: walletIdByKey.get(s.walletKey)!,
        asset: s.asset,
        network: s.network,
        balanceMinor: Money.of(s.asset, s.balance).minor,
        source: "Simulated Chain Observer",
        observedAt: day(0),
      },
    });
  }

  // 5) Liquidity policies.
  console.log("Creating liquidity policies...");
  for (const p of policies) {
    await prisma.liquidityPolicy.create({
      data: {
        asset: p.asset,
        network: p.network,
        minimumMinor: Money.of(p.asset, p.minimum).minor,
        warningBufferMinor: Money.of(p.asset, p.warningBuffer).minor,
        active: true,
      },
    });
  }

  // 6) Derive in-transit, assess liquidity, generate alerts (via domain).
  const inTransitByKey = new Map<string, Money>();
  for (const m of movements) {
    if (m.status === "processing" || m.status === "pending") {
      const key = m.kind === "transfer" ? m.counterWalletKey! : m.walletKey;
      const prev = inTransitByKey.get(key) ?? Money.zero(m.asset);
      inTransitByKey.set(key, prev.add(Money.of(m.asset, m.amount)));
    }
  }

  const liqPositions: LiquidityPositionInput[] = [];
  for (const w of wallets) {
    if (!w.monitored) continue;
    const ledgerBal = ledger.balanceOf(accountIdByKey.get(w.key)!);
    const inTransit = inTransitByKey.get(w.key) ?? Money.zero(w.asset);
    liqPositions.push({ asset: w.asset, network: w.network, available: ledgerBal.subtract(inTransit) });
  }
  const domainPolicies: LiquidityPolicy[] = policies.map((p) => ({
    asset: p.asset,
    network: p.network,
    minimum: Money.of(p.asset, p.minimum),
    warningBuffer: Money.of(p.asset, p.warningBuffer),
    active: true,
  }));
  const assessments = assessLiquidity(liqPositions, domainPolicies);
  const alerts = [...liquidityAlerts(assessments), ...detectConcentration(liqPositions, 0.6)];
  console.log(`Generating ${alerts.length} operational alerts...`);
  for (const a of alerts) {
    await prisma.alert.create({
      data: {
        severity: a.severity,
        category: a.category,
        title: a.title,
        description: a.description,
        asset: a.asset,
        network: a.network,
      },
    });
  }

  // 7) Run the real reconciliation engine and persist the run.
  console.log("Running reconciliation...");
  const internalPositions: InternalPosition[] = [];
  for (const w of wallets) {
    if (!w.monitored) continue;
    internalPositions.push({
      walletId: walletIdByKey.get(w.key)!,
      walletLabel: w.label,
      asset: w.asset,
      network: w.network,
      internalBalance: ledger.balanceOf(accountIdByKey.get(w.key)!),
      inTransit: inTransitByKey.get(w.key) ?? Money.zero(w.asset),
      lastSyncedAt: day(0),
    });
  }
  const externalSnaps: ExternalSnapshot[] = snapshots.map((s) => ({
    walletId: walletIdByKey.get(s.walletKey)!,
    asset: s.asset,
    network: s.network,
    externalBalance: Money.of(s.asset, s.balance),
    observedAt: day(0),
  }));
  const recon = reconcile(internalPositions, externalSnaps);
  const walletLabelById = new Map([...walletIdByKey].map(([k, v]) => [v, wallets.find((w) => w.key === k)!.label]));
  await prisma.reconciliationRun.create({
    data: {
      startedAt: day(0),
      finishedAt: day(0),
      linesTotal: recon.summary.linesTotal,
      matched: recon.summary.matched,
      divergent: recon.summary.divergent,
      unidentified: recon.summary.unidentified,
      pending: recon.summary.pending,
      duplicate: recon.summary.duplicate,
      totalAbsDiffMinorUsd: recon.summary.totalAbsoluteDifference.minor,
      externalSource: "Simulated Chain Observer",
      lines: {
        create: recon.lines.map((l) => ({
          walletId: walletIdByKey.has(l.walletId) ? l.walletId : null,
          walletLabel: walletLabelById.get(l.walletId) ?? l.walletLabel,
          asset: l.asset,
          network: l.network,
          internalMinor: l.internalBalance.minor,
          externalMinor: l.externalBalance.minor,
          differenceMinor: l.difference.minor,
          status: l.status,
          note: l.note,
          lastSyncedAt: l.lastSyncedAt,
        })),
      },
    },
  });
  console.log(`Reconciliation: ${JSON.stringify({ ...recon.summary, totalAbsoluteDifference: recon.summary.totalAbsoluteDifference.toString() })}`);

  // 8) Sample on/off-ramp conversions in various states.
  console.log("Creating conversions...");
  const quoteBRLtoUSDC = quoteConversion({
    fromCurrency: "BRL", toCurrency: "USDC", fromAmount: Money.of("BRL", "50000.00"),
    referenceRate: "0.1805", spread: "0.005", feeFraction: "0.001", provider: "SimRamp", ttlSeconds: 120,
    rateProvenance: simulated("Simulated Rate Oracle"), now: day(3),
  });
  const quoteUSDCtoBRL = quoteConversion({
    fromCurrency: "USDC", toCurrency: "BRL", fromAmount: Money.of("USDC", "20000.000000"),
    referenceRate: "5.42", spread: "0.006", feeFraction: "0.0012", provider: "SimRamp", ttlSeconds: 120,
    rateProvenance: simulated("Simulated Rate Oracle"), now: day(1),
  });
  const quoteUSDtoUSDC = quoteConversion({
    fromCurrency: "USD", toCurrency: "USDC", fromAmount: Money.of("USD", "100000.00"),
    referenceRate: "1", spread: "0.001", feeFraction: "0.0005", provider: "SimRamp", ttlSeconds: 120,
    rateProvenance: simulated("Simulated Rate Oracle"), now: day(5),
  });

  const conversions: { q: typeof quoteBRLtoUSDC; status: "completed" | "processing" | "quoted"; when: number }[] = [
    { q: quoteUSDtoUSDC, status: "completed", when: 5 },
    { q: quoteBRLtoUSDC, status: "processing", when: 3 },
    { q: quoteUSDCtoBRL, status: "quoted", when: 1 },
  ];
  for (const c of conversions) {
    await prisma.conversion.create({
      data: {
        status: c.status,
        fromCurrency: c.q.fromCurrency,
        toCurrency: c.q.toCurrency,
        fromAmountMinor: c.q.fromAmount.minor,
        referenceRate: c.q.referenceRate,
        spread: c.q.spread,
        effectiveRate: c.q.effectiveRate,
        feesMinor: c.q.fees.minor,
        estimatedReceivedMinor: c.q.estimatedReceived.minor,
        provider: c.q.provider,
        rateSource: c.q.rateProvenance.source,
        rateAsOf: new Date(c.q.rateProvenance.asOf),
        expiresAt: c.q.expiresAt,
        createdAt: day(c.when),
        updatedAt: day(0),
      },
    });
  }

  // 9) Activity log — a narrative of the operation.
  console.log("Writing activity log...");
  const events: { type: string; category: string; description: string; severity: "info" | "warning" | "critical"; when: number }[] = [
    { type: "wallet.created", category: "wallets", description: "6 treasury wallets registered across 5 networks", severity: "info", when: 90 },
    { type: "balance.updated", category: "treasury", description: "Initial funding of $1,040,000 across USDC and USDT", severity: "info", when: 90 },
    { type: "transaction.identified", category: "transactions", description: "Confirmed inbound deposit of 90,000 USDC on Ethereum", severity: "info", when: 40 },
    { type: "config.changed", category: "liquidity", description: "6 liquidity policies configured", severity: "info", when: 30 },
    { type: "transaction.identified", category: "transactions", description: "Internal transfer of 40,000 USDC from Ethereum to Arbitrum", severity: "info", when: 30 },
    { type: "transaction.failed", category: "transactions", description: "Withdrawal of 15,000 USDT on Ethereum failed", severity: "warning", when: 10 },
    { type: "conversion.created", category: "onofframp", description: "On-ramp of 100,000 USD to USDC completed", severity: "info", when: 5 },
    { type: "liquidity.alert", category: "liquidity", description: "Critical: liquidity breach on USDC / Base", severity: "critical", when: 1 },
    { type: "reconciliation.executed", category: "reconciliation", description: `Reconciliation run: ${recon.summary.matched} matched, ${recon.summary.divergent} divergent, ${recon.summary.pending} pending`, severity: recon.summary.divergent > 0 ? "warning" : "info", when: 0 },
    { type: "reconciliation.divergence", category: "reconciliation", description: "Divergence of 1,500 USDT found on Ethereum", severity: "warning", when: 0 },
  ];
  for (const e of events) {
    await prisma.activityEvent.create({
      data: { type: e.type, category: e.category, description: e.description, severity: e.severity, createdAt: day(e.when) },
    });
  }

  console.log("\nSeed complete ✔");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
