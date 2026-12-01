"use client";

import { useState, useEffect, useCallback } from "react";
import { message } from "antd";
import { useTranslations } from "next-intl";
import {
  DEFAULT_ONLINE_MENU_MODE,
  DEFAULT_ONLINE_ORDERS_EXPIRE_MINUTES,
  DEFAULT_POS_CHECKOUT_CONFIG,
} from "@pippo/shared";
import { AppSettings } from "@/features/settings/types";
import { getSettings, saveSettings, testConnection } from "@/features/settings/services/settings.service";

export function useSettings() {
  const t = useTranslations("settings.errors");
  const [settings, setSettings] = useState<AppSettings>({
    telegram_bot_token: "",
    telegram_chat_id: "",
    telegram_enabled: false,
    chat_ia_enabled: false,
    kitchen_stage_warning_minutes: 7,
    kitchen_late_threshold_minutes: 10,
    kitchen_visible_category_ids: [],
    kitchen_color_fresh: "#16a34a",
    kitchen_color_warning: "#d97706",
    kitchen_color_late: "#dc2626",
    kitchen_auto_expire_enabled: true,
    printer_paper_width: 58,
    printer_business_name: "GU PIZZA",
    use_stock: true,
    pos_enable_table_number: false,
    stock_deduct_resale: true,
    stock_deduct_insumos: true,
    stock_deduct_made_unit: false,
    online_orders_whatsapp: "",
    online_orders_expire_minutes: DEFAULT_ONLINE_ORDERS_EXPIRE_MINUTES,
    online_menu_mode: DEFAULT_ONLINE_MENU_MODE,
    online_menu_category_ids: [],
    online_menu_product_ids: [],
    pos_order_types: DEFAULT_POS_CHECKOUT_CONFIG.order_types,
    pos_default_order_type: "",
    pos_enable_pedidos_ya: DEFAULT_POS_CHECKOUT_CONFIG.enable_pedidos_ya,
    pos_payment_methods: DEFAULT_POS_CHECKOUT_CONFIG.payment_methods,
    pos_default_payment_method: "",
    pos_enable_notes: DEFAULT_POS_CHECKOUT_CONFIG.enable_notes,
    pos_skip_confirm_step: DEFAULT_POS_CHECKOUT_CONFIG.skip_confirm_step,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"idle" | "success" | "error">("idle");
  const [testError, setTestError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getSettings();
      setSettings(data);
    } catch {
      message.error(t("loadSettings"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);

  const handleChange = useCallback((field: keyof AppSettings, value: string | boolean | number | string[]) => {
    setSettings((prev) => ({ ...prev, [field]: value }));
    setTestResult("idle");
  }, []);

  const handleTest = useCallback(async () => {
    setTesting(true);
    setTestResult("idle");
    setTestError("");
    try {
      const result = await testConnection(settings.telegram_bot_token, settings.telegram_chat_id);
      if (result.ok) {
        setTestResult("success");
      } else {
        setTestResult("error");
        setTestError(result.error ?? t("testUnknownError"));
      }
    } catch {
      setTestResult("error");
      setTestError(t("testConnFailed"));
    } finally {
      setTesting(false);
    }
  }, [settings.telegram_bot_token, settings.telegram_chat_id, t]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await saveSettings(settings);
      message.success(t("saved"));
      await load();
    } catch (err) {
      // activating chat_ia_enabled can fail with a specific reason (bad
      // token, webhook rejected) — show that instead of a generic message.
      message.error(err instanceof Error && err.message ? err.message : t("saveSettings"));
    } finally {
      setSaving(false);
    }
  }, [settings, load, t]);

  return {
    settings,
    loading,
    saving,
    testing,
    testResult,
    testError,
    handleChange,
    handleTest,
    handleSave,
  };
}
