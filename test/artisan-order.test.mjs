import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import artisanRoutes from "../routes/artisan.routes.js";
import orderRoutes from "../routes/order.routes.js";
import {
  calculateOrderItemsSubtotal,
  createArtisanPrintPayload,
  filterArtisanOrderItems,
} from "../utils/artisanOrder.js";
import { getOrderShippingFee } from "../utils/orderPricing.js";

test("artisan order items exclude other artisans and deleted products", () => {
  const items = [
    { product: { artisan: "artisan-a" }, quantity: 2, price: 12 },
    { product: { artisan: "artisan-b" }, quantity: 4, price: 90 },
    { product: null, quantity: 1, price: 3 },
  ];

  const scopedItems = filterArtisanOrderItems(items, "artisan-a");

  assert.deepEqual(scopedItems, [items[0]]);
  assert.equal(calculateOrderItemsSubtotal(scopedItems), 24);
});

test("artisan order item filtering supports populated artisan references", () => {
  const items = [
    { product: { artisan: { _id: "artisan-a" } }, quantity: 3, price: 5.5 },
  ];

  assert.deepEqual(filterArtisanOrderItems(items, "artisan-a"), items);
  assert.equal(calculateOrderItemsSubtotal(items), 16.5);
});

test("print payload includes only owned items and the artisan-specific subtotal", () => {
  const order = {
    _id: "order-1",
    createdAt: "2026-12-01T10:00:00.000Z",
    status: "pending",
    paymentMethod: "cash_on_delivery",
    user: { name: "Client", email: "client@example.test", password: "excluded" },
    shippingAddress: {
      fullName: "Client",
      phone: "555-0100",
      address: "Rue 1",
      city: "Tunis",
      postalCode: "1000",
      notes: "Leave the package with the concierge",
    },
    items: [
      { product: { title: "Tapis", artisan: "artisan-a" }, quantity: 2, price: 18 },
      { product: { title: "Poterie", artisan: "artisan-b" }, quantity: 1, price: 70 },
    ],
    total: 106,
  };

  const payload = createArtisanPrintPayload(order, "artisan-a", {
    name: "Artisan A",
    phone: "+216 20 123 456",
  });

  assert.deepEqual(payload.items, [
    { product: { title: "Tapis" }, quantity: 2, price: 18 },
  ]);
  assert.equal(payload.total, 36);
  assert.equal(payload.shippingFee, 8);
  assert.deepEqual(payload.artisanContacts, [
    { name: "Artisan A", phone: "+216 20 123 456" },
  ]);
  assert.deepEqual(payload.user, { name: "Client", email: "client@example.test" });
  assert.deepEqual(payload.shippingAddress, {
    fullName: "Client",
    phone: "555-0100",
    address: "Rue 1",
    city: "Tunis",
    postalCode: "1000",
    notes: "Leave the package with the concierge",
  });
  assert.notEqual(payload.total, order.total);
  assert.equal(JSON.stringify(payload).includes("Poterie"), false);
});

test("delivery fees use the saved amount or the legacy delivery-order fallback", () => {
  assert.equal(getOrderShippingFee({ shippingFee: 8, shippingAddress: {} }), 8);
  assert.equal(getOrderShippingFee({ shippingAddress: {} }), 8);
  assert.equal(getOrderShippingFee({}), 0);
});

test("print and deletion endpoints require authentication", async () => {
  const app = express();
  app.use("/api/orders", orderRoutes);

  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, "127.0.0.1", () => resolve(listeningServer));
  });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/orders`;
    const printResponse = await fetch(`${baseUrl}/artisan/order-1/print`);
    const batchPrintResponse = await fetch(`${baseUrl}/artisan/print-batch`);
    const deleteResponse = await fetch(`${baseUrl}/order-1`, { method: "DELETE" });
    assert.equal(printResponse.status, 401);
    assert.equal(batchPrintResponse.status, 401);
    assert.equal(deleteResponse.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("artisan phone update requires authentication", async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/artisans", artisanRoutes);

  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, "127.0.0.1", () => resolve(listeningServer));
  });

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/artisans/me/phone`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "+216 20 123 456" }),
      }
    );
    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
