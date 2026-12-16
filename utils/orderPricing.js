export const SHIPPING_FEE = 8;

export function getOrderShippingFee(order) {
  if (typeof order.shippingFee === "number" && Number.isFinite(order.shippingFee)) {
    return order.shippingFee;
  }

  return order.shippingAddress ? SHIPPING_FEE : 0;
}
