"use client";

import { Form, Switch, Space, Typography } from "antd";
import { useTranslations } from "next-intl";

const { Text } = Typography;

interface KitchenAutoExpireFieldProps {
  enabled: boolean;
  onChange: (value: boolean) => void;
}

// Extracted instead of inlined: KitchenSettingsForm is already past the 200
// line component limit (see CLAUDE.md).
export function KitchenAutoExpireField({ enabled, onChange }: KitchenAutoExpireFieldProps) {
  const t = useTranslations("settings.kitchen");

  return (
    <Form.Item label={t("autoExpireLabel")} extra={t("autoExpireExtra")}>
      <Space align="center">
        <Switch checked={enabled} onChange={onChange} />
        <Text type="secondary">
          {enabled ? t("autoExpireOn") : t("autoExpireOff")}
        </Text>
      </Space>
    </Form.Item>
  );
}
