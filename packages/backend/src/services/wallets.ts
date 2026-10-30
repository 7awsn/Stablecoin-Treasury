/**
 * Wallets service: list (with derived balances), create, update, deactivate.
 */

import type { PrismaClient } from "@prisma/client";
import { derived, type CurrencyCode, type Network, type WalletDTO } from "@treasury/shared";
import { getWalletPositions, type WalletPosition } from "./positions.js";
import { recordActivity } from "./activity.js";
import { NotFoundError, ValidationError } from "./transactions.js";

function toWalletDTO(p: WalletPosition): WalletDTO {
  return {
    id: p.walletId,
    label: p.label,
    address: p.address,
    network: p.network,
    asset: p.asset,
    monitored: p.monitored,
    balance: p.balance.toDTO(),
    available: p.available.toDTO(),
    inTransit: p.inTransit.toDTO(),
    lastSyncedAt: p.lastSyncedAt?.toISOString() ?? null,
    provenance: derived("Internal Ledger"),
  };
}

export async function listWallets(prisma: PrismaClient): Promise<WalletDTO[]> {
  const positions = await getWalletPositions(prisma);
  return positions.map(toWalletDTO);
}

export async function getWallet(prisma: PrismaClient, id: string): Promise<WalletDTO | null> {
  const positions = await getWalletPositions(prisma);
  const match = positions.find((p) => p.walletId === id);
  return match ? toWalletDTO(match) : null;
}

export interface CreateWalletInput {
  label: string;
  address: string;
  network: Network;
  asset: CurrencyCode;
  monitored?: boolean;
}

export async function createWallet(
  prisma: PrismaClient,
  input: CreateWalletInput,
): Promise<WalletDTO> {
  const monitored = input.monitored ?? true;
  const wallet = await prisma.$transaction(async (db) => {
    const created = await db.wallet.create({
      data: {
        label: input.label,
        address: input.address,
        network: input.network,
        asset: input.asset,
        monitored,
      },
    });
    if (monitored) {
      await db.account.create({
        data: {
          name: input.label,
          type: "wallet",
          currency: input.asset,
          normalSide: "debit",
          walletId: created.id,
        },
      });
    }
    await recordActivity(db, {
      type: "wallet.created",
      category: "wallets",
      description: `Wallet registered: ${input.label} (${input.asset} on ${input.network})`,
      referenceType: "wallet",
      referenceId: created.id,
    });
    return created;
  });

  const dto = await getWallet(prisma, wallet.id);
  if (!dto) throw new NotFoundError("wallet not found after creation");
  return dto;
}

export async function updateWallet(
  prisma: PrismaClient,
  id: string,
  patch: { label?: string; monitored?: boolean },
): Promise<WalletDTO> {
  const existing = await prisma.wallet.findUnique({ where: { id }, include: { account: true } });
  if (!existing) throw new NotFoundError("wallet not found");

  await prisma.$transaction(async (db) => {
    await db.wallet.update({
      where: { id },
      data: {
        label: patch.label ?? existing.label,
        monitored: patch.monitored ?? existing.monitored,
      },
    });
    // Monitoring a wallet that lacks an account creates one.
    if (patch.monitored === true && !existing.account) {
      await db.account.create({
        data: {
          name: patch.label ?? existing.label,
          type: "wallet",
          currency: existing.asset,
          normalSide: "debit",
          walletId: id,
        },
      });
    }
    await recordActivity(db, {
      type: "wallet.updated",
      category: "wallets",
      description: `Wallet updated: ${patch.label ?? existing.label}`,
      referenceType: "wallet",
      referenceId: id,
    });
  });

  const dto = await getWallet(prisma, id);
  if (!dto) throw new NotFoundError("wallet not found");
  return dto;
}

export async function deactivateWallet(prisma: PrismaClient, id: string): Promise<WalletDTO> {
  const existing = await prisma.wallet.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError("wallet not found");
  if (!existing.monitored) throw new ValidationError("wallet is already deactivated");
  return updateWallet(prisma, id, { monitored: false });
}
