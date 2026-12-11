import { nestFetch, describeRequestError } from "@/lib/nestFetch";
import { API_ENDPOINTS } from "@/lib/api-endpoints";
import type { CashExpenseCategory, CashSession, CashSessionListRow } from "../types/cashbox.types";

interface SessionActionResult {
  ok: boolean;
  session?: CashSession;
  error?: string;
}

/** `failed` separa "no hay caja abierta" de "no pude preguntar". */
type CurrentSessionResult =
  | { failed: false; session: CashSession | null }
  | { failed: true };

// Ninguna de estas llamadas lanza: el hook apaga sus estados de carga con el
// resultado, y si una excepción se escapaba el botón de caja desaparecía del
// header del POS (CashboxHeaderSlot oculta todo mientras loading sea true).
async function sessionAction(
  path: string,
  body: unknown,
  fallback: string,
): Promise<SessionActionResult> {
  try {
    const res = await nestFetch(path, { method: "POST", body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error ?? fallback };
    return { ok: true, session: data };
  } catch (err) {
    return { ok: false, error: describeRequestError(err) };
  }
}

export const CashboxService = {
  async getCurrentSession(branchId: string): Promise<CurrentSessionResult> {
    try {
      const res = await nestFetch(API_ENDPOINTS.cashbox.current(branchId));
      if (!res.ok) return { failed: true };
      // Sin sesión abierta, el backend devuelve null — NestJS manda el body
      // vacío en ese caso (no el string "null"), y res.json() no parsea "".
      const text = await res.text();
      return { failed: false, session: text ? JSON.parse(text) : null };
    } catch {
      return { failed: true };
    }
  },

  async openSession(branchId: string, openingAmount: number): Promise<SessionActionResult> {
    return sessionAction(
      API_ENDPOINTS.cashbox.open,
      { branch_id: branchId, opening_amount: openingAmount },
      "No se pudo abrir la caja",
    );
  },

  async addExpense(
    sessionId: string,
    amount: number,
    category: CashExpenseCategory,
    note: string | undefined,
  ): Promise<SessionActionResult> {
    return sessionAction(
      API_ENDPOINTS.cashbox.addExpense(sessionId),
      { amount, category, note },
      "No se pudo registrar el gasto",
    );
  },

  async closeSession(sessionId: string, countedAmount: number): Promise<SessionActionResult> {
    return sessionAction(
      API_ENDPOINTS.cashbox.close(sessionId),
      { counted_amount: countedAmount },
      "No se pudo cerrar la caja",
    );
  },

  // `params` ya viene armado por ReportFilters.buildParams() (branchId/from/to).
  async listSessions(params: string): Promise<CashSessionListRow[]> {
    try {
      const res = await nestFetch(API_ENDPOINTS.cashbox.list(params));
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  },
};
