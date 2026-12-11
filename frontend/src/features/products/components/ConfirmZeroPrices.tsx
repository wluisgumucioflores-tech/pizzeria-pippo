"use client";

import { Modal, Typography } from "antd";
import { ExclamationCircleOutlined } from "@ant-design/icons";

const { Text } = Typography;

export interface ZeroPriceEntry {
  variant: string;
  branch: string;
}

interface Texts {
  title: string;
  intro: string;
  footer: string;
  okText: string;
  cancelText: string;
}

// Last gate before a product reaches the POS at Bs 0. Saving a zero price is
// still allowed (a courtesy item is a real case), but never silently: an
// emptied field used to be stored as 0 and sold the product for free.
// Texts come from the caller because next-intl only reads inside hooks/components.
export function confirmZeroPrices(entries: ZeroPriceEntry[], texts: Texts): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: texts.title,
      icon: <ExclamationCircleOutlined style={{ color: "#faad14" }} />,
      okText: texts.okText,
      okButtonProps: { danger: true },
      cancelText: texts.cancelText,
      content: (
        <div>
          <Text>{texts.intro}</Text>
          <ul style={{ paddingLeft: 20, margin: "8px 0" }}>
            {entries.map((entry) => (
              <li key={`${entry.variant}-${entry.branch}`}>
                <Text strong>{entry.variant}</Text>
                <Text type="secondary"> — {entry.branch}</Text>
              </li>
            ))}
          </ul>
          <Text type="secondary" style={{ fontSize: 12 }}>{texts.footer}</Text>
        </div>
      ),
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}
