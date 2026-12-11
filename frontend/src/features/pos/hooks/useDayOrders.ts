"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { message } from "antd";
import { notifyOrderReady, unlockAudioOnFirstInteraction } from "@/lib/notify";
import { useNewIdAlert } from "@/lib/useNewIdAlert";
import { PosService } from "../services/pos.service";
import type { DayOrder, PaymentMethod, SplitPayment } from "../types/pos.types";

// Con señal mala el socket se reconecta cada pocos segundos, y cada
// reconexión pedía de nuevo TODOS los pedidos del día — sobre la misma
// conexión que ya estaba saturada. Ahora esas reconexiones se juntan en un
// solo refetch como mucho una vez por minuto. Es trailing (se agenda, no se
// descarta), así que no se pierde nada de lo que haya pasado mientras el
// socket estuvo caído.
const RECONNECT_REFETCH_COOLDOWN_MS = 60_000;

export function useDayOrders(branchId: string | undefined) {
  const [dayOrders, setDayOrders] = useState<DayOrder[]>([]);
  const [markingReady, setMarkingReady] = useState<string | null>(null);
  const [cancelModal, setCancelModal] = useState<DayOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [payModal, setPayModal] = useState<DayOrder | null>(null);
  const [paying, setPaying] = useState(false);
  const [addItemsModal, setAddItemsModal] = useState<DayOrder | null>(null);
  const [connected, setConnected] = useState(true);
  // Gates the ready-alert baseline: nothing beeps until the first load lands.
  const [loaded, setLoaded] = useState(false);

  const fetchInFlightRef = useRef(false);
  const lastFetchAtRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchDayOrders = useCallback(async (bid: string) => {
    fetchInFlightRef.current = true;
    try {
      const data = await PosService.getDayOrders(bid);
      // null = la petición falló. Dejamos en pantalla lo que ya estaba: antes
      // se pisaba con [] y al cajero se le vaciaba la lista de pedidos.
      if (data === null) return;
      setDayOrders(data);
      setLoaded(true);
    } finally {
      fetchInFlightRef.current = false;
      lastFetchAtRef.current = Date.now();
    }
  }, []);

  const scheduleReconnectRefetch = useCallback((bid: string) => {
    if (reconnectTimerRef.current || fetchInFlightRef.current) return;
    const wait = Math.max(0, RECONNECT_REFETCH_COOLDOWN_MS - (Date.now() - lastFetchAtRef.current));
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      void fetchDayOrders(bid);
    }, wait);
  }, [fetchDayOrders]);

  useEffect(() => {
    unlockAudioOnFirstInteraction();
  }, []);

  // One full load per branch. From here on the WebSocket below keeps dayOrders
  // in sync (new orders, kitchen status, resync on reconnect), so confirming a
  // sale no longer has to refetch the whole day — which got progressively
  // slower as orders piled up. It also isn't gated on the "Pedidos" tab being
  // open anymore: the header's pending badge reads dayOrders while the cashier
  // is still on the sale tab, and used to under-report until the first sale.
  useEffect(() => {
    if (branchId) fetchDayOrders(branchId);
  }, [branchId, fetchDayOrders]);

  // Realtime: kitchen_status updates + new orders (ej. creados por un mesero)
  useEffect(() => {
    if (!branchId) return;
    const channel = PosService.subscribeToKitchenStatus(
      branchId,
      (payload) => {
        setDayOrders((prev) =>
          prev.map((o) => o.id === payload.new.id
            ? {
                ...o,
                kitchen_status: payload.new.kitchen_status,
                ...(payload.new.payment_method !== undefined ? { payment_method: payload.new.payment_method as PaymentMethod } : {}),
              }
            : o)
        );
      },
      (order) => {
        setDayOrders((prev) => prev.some((o) => o.id === order.id) ? prev : [order, ...prev]);
      },
      () => { scheduleReconnectRefetch(branchId); },
      setConnected
    );
    return () => {
      PosService.unsubscribe(channel);
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, [branchId, scheduleReconnectRefetch]);

  useNewIdAlert(
    dayOrders.filter((o) => o.kitchen_status === "ready" && !o.cancelled_at).map((o) => o.id),
    notifyOrderReady,
    loaded
  );

  // El `finally` de acá (y el de los dos handlers de abajo) es el arreglo del
  // POS que "se trababa": si la petición se caía por timeout, el estado de
  // carga nunca volvía atrás y ese botón quedaba girando hasta recargar.
  const handleMarkReady = async (orderId: string) => {
    setMarkingReady(orderId);
    try {
      const result = await PosService.markOrderReady(orderId);
      if (!result.ok) {
        message.error(result.error ?? "No se pudo marcar el pedido como listo");
        return;
      }
      setDayOrders((prev) =>
        prev.map((o) => o.id === orderId ? { ...o, kitchen_status: "ready" } : o)
      );
    } finally {
      setMarkingReady(null);
    }
  };

  const openCancelModal = (order: DayOrder) => setCancelModal(order);
  const closeCancelModal = () => setCancelModal(null);

  const handleCancelOrder = async (orderId: string, reason: string) => {
    setCancelling(true);
    try {
      const result = await PosService.cancelOrder(orderId, reason);
      if (!result.ok) {
        message.error(result.error ?? "Error al anular la orden");
        return;
      }
      setDayOrders((prev) =>
        prev.map((o) => o.id === orderId ? { ...o, cancelled_at: new Date().toISOString() } : o)
      );
      setCancelModal(null);
      message.success("Orden anulada correctamente. Stock restaurado.");
    } finally {
      setCancelling(false);
    }
  };

  const openPayModal = (order: DayOrder) => setPayModal(order);
  const closePayModal = () => setPayModal(null);

  const handlePayOrder = async (paymentMethod: PaymentMethod, payments: SplitPayment[] | null) => {
    if (!payModal) return;
    setPaying(true);
    try {
      const result = await PosService.payOrder(payModal.id, paymentMethod, null, payments);
      if (!result.ok) {
        message.error(result.error ?? "Error al cobrar el pedido");
        return;
      }
      setDayOrders((prev) =>
        prev.map((o) => o.id === payModal.id ? { ...o, payment_method: payments ? "mixto" : paymentMethod } : o)
      );
      setPayModal(null);
      message.success("Pedido cobrado correctamente.");
    } finally {
      setPaying(false);
    }
  };

  const openAddItemsModal = (order: DayOrder) => setAddItemsModal(order);
  const closeAddItemsModal = () => setAddItemsModal(null);

  // El modal ya llamó a PosService.addItemsToOrder — acá solo se refleja el
  // resultado localmente (reabre en cocina si estaba "listo") y se refresca
  // del servidor para traer el total actualizado y los items nuevos.
  const handleItemsAdded = (orderId: string, reopened: boolean) => {
    setDayOrders((prev) =>
      prev.map((o) => o.id === orderId && reopened ? { ...o, kitchen_status: "pending" } : o)
    );
    setAddItemsModal(null);
    message.success("Items agregados al pedido.");
    if (branchId) fetchDayOrders(branchId);
  };

  return {
    dayOrders, markingReady, fetchDayOrders, handleMarkReady,
    cancelModal, cancelling, openCancelModal, closeCancelModal, handleCancelOrder,
    payModal, paying, openPayModal, closePayModal, handlePayOrder,
    addItemsModal, openAddItemsModal, closeAddItemsModal, handleItemsAdded,
    connected,
  };
}
