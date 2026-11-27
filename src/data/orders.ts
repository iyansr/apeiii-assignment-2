// In-memory fixtures standing in for the order and shipping services.

export type OrderStatus = "processing" | "shipped" | "delivered" | "refunded";

export type Order = {
  id: string;
  customer: string;
  item: string;
  amountIdr: number;
  status: OrderStatus;
};

export type Shipment = {
  carrier: string;
  trackingNo: string;
  eta: string;
  lastScan: string;
};

export const ORDERS: Record<string, Order> = {
  "A-100": { id: "A-100", customer: "Budi", item: "Mechanical keyboard", amountIdr: 1_250_000, status: "shipped" },
  "A-101": { id: "A-101", customer: "Sari", item: "USB-C hub", amountIdr: 450_000, status: "delivered" },
  "A-102": { id: "A-102", customer: "Rina", item: "4K monitor", amountIdr: 4_800_000, status: "processing" },
};

export const SHIPMENTS: Record<string, Shipment> = {
  "A-100": { carrier: "JNE", trackingNo: "JNE123456", eta: "2026-11-29", lastScan: "Jakarta sorting hub" },
  "A-101": { carrier: "SiCepat", trackingNo: "SC998877", eta: "2026-11-25", lastScan: "Delivered to recipient" },
};
