/**
 * Liquidity service: assess live positions against policies, and manage the
 * policies themselves. The assessment math lives in the tested domain.
 */

import type { PrismaClient } from "@prisma/client";
import {
  type CurrencyCode,
  type LiquidityPolicyDTO,
  type LiquidityPositionDTO,
  type Network,
} from "@treasury/shared";
import { Money } from "../domain/money.js";
import {
  assessLiquidity,
  type LiquidityPolicy,
  type LiquidityPositionInput,
} from "../domain/liquidity.js";
import { getWalletPositions } from "./positions.js";
import { recordActivity } from "./activity.js";

async function loadDomainPolicies(prisma: PrismaClient): Promise<LiquidityPolicy[]> {
  const policies = await prisma.liquidityPolicy.findMany();
  return policies.map((p) => ({
    asset: p.asset as CurrencyCode,
    network: p.network as Network,
    minimum: Money.fromMinor(p.asset as CurrencyCode, p.minimumMinor),
    warningBuffer: Money.fromMinor(p.asset as CurrencyCode, p.warningBufferMinor),
    active: p.active,
  }));
}

export async function getLiquidityPositions(
  prisma: PrismaClient,
): Promise<LiquidityPositionDTO[]> {
  const [positions, policies] = await Promise.all([
    getWalletPositions(prisma),
    loadDomainPolicies(prisma),
  ]);
  const monitored = positions.filter((p) => p.monitored);

  // Aggregate available per asset/network (there can be one wallet each here,
  // but aggregate defensively in case of multiple wallets on the same pair).
  const grouped = new Map<string, LiquidityPositionInput>();
  for (const p of monitored) {
    const key = `${p.asset}:${p.network}`;
    const prev = grouped.get(key);
    grouped.set(key, {
      asset: p.asset,
      network: p.network,
      available: prev ? prev.available.add(p.available) : p.available,
    });
  }

  const assessments = assessLiquidity([...grouped.values()], policies);
  return assessments.map((a) => ({
    asset: a.asset,
    network: a.network,
    available: a.available.toDTO(),
    minimum: a.minimum?.toDTO() ?? null,
    headroom: a.headroom?.toDTO() ?? null,
    coverageRatio: a.coverageRatio,
    status: a.status,
  }));
}

export async function listPolicies(prisma: PrismaClient): Promise<LiquidityPolicyDTO[]> {
  const policies = await prisma.liquidityPolicy.findMany({ orderBy: [{ asset: "asc" }, { network: "asc" }] });
  return policies.map((p) => ({
    id: p.id,
    asset: p.asset as CurrencyCode,
    network: p.network as Network,
    minimum: Money.fromMinor(p.asset as CurrencyCode, p.minimumMinor).toDTO(),
    warningBuffer: Money.fromMinor(p.asset as CurrencyCode, p.warningBufferMinor).toDTO(),
    active: p.active,
  }));
}

export interface UpsertPolicyInput {
  asset: CurrencyCode;
  network: Network;
  minimum: string;
  warningBuffer: string;
  active?: boolean;
}

export async function upsertPolicy(
  prisma: PrismaClient,
  input: UpsertPolicyInput,
): Promise<LiquidityPolicyDTO> {
  const minimum = Money.of(input.asset, input.minimum);
  const warningBuffer = Money.of(input.asset, input.warningBuffer);
  const saved = await prisma.liquidityPolicy.upsert({
    where: { asset_network: { asset: input.asset, network: input.network } },
    update: {
      minimumMinor: minimum.minor,
      warningBufferMinor: warningBuffer.minor,
      active: input.active ?? true,
    },
    create: {
      asset: input.asset,
      network: input.network,
      minimumMinor: minimum.minor,
      warningBufferMinor: warningBuffer.minor,
      active: input.active ?? true,
    },
  });
  await recordActivity(prisma, {
    type: "config.changed",
    category: "liquidity",
    description: `Liquidity policy set: ${input.asset}/${input.network} min ${input.minimum}`,
    referenceType: "policy",
    referenceId: saved.id,
  });
  return {
    id: saved.id,
    asset: saved.asset as CurrencyCode,
    network: saved.network as Network,
    minimum: Money.fromMinor(saved.asset as CurrencyCode, saved.minimumMinor).toDTO(),
    warningBuffer: Money.fromMinor(saved.asset as CurrencyCode, saved.warningBufferMinor).toDTO(),
    active: saved.active,
  };
}
