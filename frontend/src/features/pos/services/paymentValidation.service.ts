import { io, type Socket } from "socket.io-client";
import { getToken } from "@/lib/auth";
import { nestFetch } from "@/lib/nestFetch";
import { API_ENDPOINTS } from "@/lib/api-endpoints";
import type { PaymentMatchedPayload } from "../types/payment-validation.types";

const NEST_API_URL = process.env.NEXT_PUBLIC_NEST_API_URL;

type MatchSubscription = { socket: Socket };

export const PaymentValidationService = {
  /** null = no se pudo abrir la validación; el cajero cobra a mano. */
  async start(branchId: string, amount: number): Promise<{ requestId: string } | null> {
    try {
      const res = await nestFetch(API_ENDPOINTS.paymentValidation.start, {
        method: "POST",
        body: JSON.stringify({ branch_id: branchId, amount }),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  // reject/cancel son fire-and-forget: nadie espera su resultado, así que una
  // excepción acá solo podía terminar en un unhandled rejection.
  async reject(requestId: string, notificationId: string): Promise<void> {
    try {
      await nestFetch(API_ENDPOINTS.paymentValidation.reject, {
        method: "POST",
        body: JSON.stringify({ request_id: requestId, notification_id: notificationId }),
      });
    } catch {
      // El backend caduca la petición solo por ventana de tiempo.
    }
  },

  async cancel(requestId: string): Promise<void> {
    try {
      await nestFetch(API_ENDPOINTS.paymentValidation.cancel, {
        method: "POST",
        body: JSON.stringify({ request_id: requestId }),
      });
    } catch {
      // Idem: no hay nada que reintentar del lado del cajero.
    }
  },

  subscribeToMatch(branchId: string, onMatched: (payload: PaymentMatchedPayload) => void): MatchSubscription {
    const socket: Socket = io(NEST_API_URL, {
      auth: (cb) => { getToken().then((token) => cb({ token })); },
      query: { branchId },
      transports: ["websocket"],
    });
    socket.on("payment:matched", onMatched);
    return { socket };
  },

  unsubscribe(subscription: MatchSubscription) {
    subscription.socket.disconnect();
  },
};
