import crypto from "crypto";
import { cookies } from "next/headers";
import { findCardByToken, type Card } from "./store";

export const CARD_COOKIE = "tb_session";
export const ADMIN_COOKIE = "tb_admin";

export async function currentCard(): Promise<Card | null> {
  const store = await cookies();
  const token = store.get(CARD_COOKIE)?.value;
  if (!token) return null;
  const card = findCardByToken(token);
  return card && !card.disabled ? card : null;
}

export function adminPassword(): string {
  return process.env.ADMIN_PASSWORD || "admin123";
}

export function adminToken(): string {
  return crypto.createHash("sha256").update(`easy-box-admin:${adminPassword()}`).digest("hex");
}

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return store.get(ADMIN_COOKIE)?.value === adminToken();
}

export function publicCard(card: Card) {
  return { key: card.key, points: card.points, totalPoints: card.totalPoints };
}
