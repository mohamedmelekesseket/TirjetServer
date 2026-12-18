import { getOrderShippingFee } from "./orderPricing.js";

export function filterArtisanOrderItems(items, artisanId) {
  const currentArtisanId = artisanId.toString();

  return items.filter((item) => {
    const productArtisanId = item.product?.artisan?._id ?? item.product?.artisan;
    return productArtisanId?.toString() === currentArtisanId;
  });
}

export function calculateOrderItemsSubtotal(items) {
  return items.reduce((subtotal, item) => subtotal + item.price * item.quantity, 0);
}

export function createArtisanPrintPayload(order, artisanId, artisanContact) {
  const items = filterArtisanOrderItems(order.items, artisanId);
  const address = order.shippingAddress;

  return {
    _id: order._id,
    createdAt: order.createdAt,
    status: order.status,
    paymentMethod: order.paymentMethod,
    user: order.user
      ? { name: order.user.name, email: order.user.email }
      : undefined,
    shippingAddress: address
      ? {
          fullName: address.fullName,
          phone: address.phone,
          address: address.address,
          city: address.city,
          postalCode: address.postalCode,
          notes: address.notes,
        }
      : undefined,
    shippingFee: getOrderShippingFee(order),
    artisanContacts: artisanContact ? [artisanContact] : [],
    items: items.map((item) => ({
      product: item.product ? { title: item.product.title } : null,
      quantity: item.quantity,
      price: item.price,
    })),
    total: calculateOrderItemsSubtotal(items),
  };
}
