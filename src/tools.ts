import { createTool } from "@anvia/core";
import { z } from "zod";

import { ORDERS, SHIPMENTS } from "./data/orders";
import { timed } from "./utils/tool-timer";

// Simulated upstream latency so toolConcurrency differences are measurable.
const LOOKUP_LATENCY_MS = 800;

function lookup<T>(run: () => T): Promise<T> {
  return timed(async () => {
    await Bun.sleep(LOOKUP_LATENCY_MS);
    return run();
  });
}

const OrderId = z.string().describe("Order ID, e.g. A-100");

export const getOrder = createTool({
  name: "get_order",
  description: "Look up one order by ID: customer, item, amount in IDR, and status. Read-only.",
  inputSchema: z.object({ orderId: OrderId }),
  handler: ({ orderId }) => lookup(() => ORDERS[orderId] ?? { error: `Order ${orderId} not found` }),
});

export const getShipment = createTool({
  name: "get_shipment",
  description: "Look up shipment tracking for one order ID: carrier, tracking number, ETA, last scan. Read-only.",
  inputSchema: z.object({ orderId: OrderId }),
  handler: ({ orderId }) =>
    lookup(() => SHIPMENTS[orderId] ?? { error: `No shipment for order ${orderId} yet` }),
});

export const refundOrder = createTool({
  name: "refund_order",
  description: "Refund an order in full. Moves money, so a human must approve it first.",
  inputSchema: z.object({
    orderId: OrderId,
    reason: z.string().describe("Short reason given by the customer"),
  }),
  requiresApproval: true,
  handler: ({ orderId, reason }) => {
    const order = ORDERS[orderId];
    if (!order) return { error: `Order ${orderId} not found` };
    if (order.status === "refunded") return { error: `Order ${orderId} is already refunded` };
    order.status = "refunded";
    return { ok: true, orderId, refundedIdr: order.amountIdr, reason };
  },
});

export const tools = [getOrder, getShipment, refundOrder];
