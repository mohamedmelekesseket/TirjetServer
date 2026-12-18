import Order from "../models/Order.js";
import Product from "../models/Product.js";
import { getProductPrice } from "../utils/productPricing.js";
import Cart from "../models/Cart.js";
import ArtisanProfile from "../models/ArtisanProfile.js";
import User from "../models/User.js";
import { createNotification, getAdminUsers } from "./notification.controller.js";
import { sendNotificationEmail } from "../utils/emailService.js";
import {
  calculateOrderItemsSubtotal,
  createArtisanPrintPayload,
  filterArtisanOrderItems,
} from "../utils/artisanOrder.js";
import { SHIPPING_FEE } from "../utils/orderPricing.js";

// ─────────────────────────────────────────
// Revenue sync helper
// Called fire-and-forget when an order is marked "delivered"
// ─────────────────────────────────────────
async function syncRevenueOnDelivered(order) {
  try {
    const populated = await Order.findById(order._id).populate("items.product", "artisan price quantity");

    // Collect unique artisan user IDs from this order
    const artisanUserIds = [
      ...new Set(
        populated.items
          .map((i) => i.product?.artisan?.toString())
          .filter(Boolean)
      ),
    ];

    if (!artisanUserIds.length) return;

    const d     = order.createdAt ?? new Date();
    const month = d.getMonth() + 1;
    const year  = d.getFullYear();
    const start = new Date(year, month - 1, 1);
    const end   = new Date(year, month, 1);

    await Promise.all(
      artisanUserIds.map(async (artisanUserId) => {
        // Get all products belonging to this artisan
        const artisanProducts = await Product.find({ artisan: artisanUserId }).select("_id");
        const productIds      = artisanProducts.map((p) => p._id);

        // Sum only THIS artisan's items across all delivered orders this month
        const [result] = await Order.aggregate([
          {
            $match: {
              "items.product": { $in: productIds },
              status:    "delivered",
              createdAt: { $gte: start, $lt: end },
            },
          },
          { $unwind: "$items" },
          { $match: { "items.product": { $in: productIds } } },
          {
            $group: {
              _id:   null,
              total: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
            },
          },
        ]);

        const amount = result?.total ?? 0;

        const profile = await ArtisanProfile.findOne({ user: artisanUserId });
        if (!profile) return;

        const entryIndex = profile.revenus?.findIndex(
          (r) => r.month === month && r.year === year
        ) ?? -1;

        if (entryIndex >= 0) {
          profile.revenus[entryIndex].amount = amount;
        } else {
          profile.revenus = [...(profile.revenus ?? []), { month, year, amount }];
        }

        await profile.save();
      })
    );
  } catch (err) {
    // Non-blocking — never fails the request
    console.error("[syncRevenueOnDelivered]", err.message);
  }
}

// ─────────────────────────────────────────
// @desc    Checkout from cart → create order
// @route   POST /api/orders/checkout
// @access  Private
// ─────────────────────────────────────────
export const checkoutFromCart = async (req, res) => {
  try {
    const { shippingAddress, paymentMethod = "card" } = req.body;

    if (!shippingAddress?.fullName || !shippingAddress?.phone || !shippingAddress?.address) {
      return res.status(400).json({ message: "Shipping address is incomplete" });
    }

    const cart = await Cart.findOne({ user: req.user._id }).populate("items.product");
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ message: "Cart is empty" });
    }

    const validItems = cart.items.filter((item) => item.product != null);
    if (validItems.length === 0) {
      return res.status(400).json({ message: "All products in your cart are no longer available" });
    }

    let total = 0;
    const resolvedItems = [];

    for (const item of validItems) {
      const p = item.product;
      if (!p.isApproved) throw new Error(`Product "${p.title}" is not approved yet`);
      if (p.stock < item.quantity) throw new Error(`Not enough stock for "${p.title}" (available: ${p.stock})`);
      const price = getProductPrice(p);
      total += price * item.quantity;
      resolvedItems.push({ product: p._id, quantity: item.quantity, price });
    }

    const order = await Order.create({
      user: req.user._id,
      items: resolvedItems,
      total,
      shippingFee: SHIPPING_FEE,
      status: "pending",
      shippingAddress,
      paymentMethod,
    });

    await Promise.all(
      resolvedItems.map(({ product, quantity }) =>
        Product.findByIdAndUpdate(product, { $inc: { stock: -quantity } })
      )
    );

    await Cart.findOneAndDelete({ user: req.user._id });

    // ── Create notifications for admins ───────────────────────────────────────
    const admins = await getAdminUsers();
    const customer = await User.findById(req.user._id).select("name email");
    
    for (const admin of admins) {
      await createNotification({
        recipient: admin._id,
        type: "new_order",
        title: "Nouvelle Commande",
        message: `${customer.name} a passé une commande de ${total} TND`,
        relatedId: order._id,
        relatedModel: "Order",
      });

      // Send email to admin
      await sendNotificationEmail(admin.email, "new_order_admin", {
        customerName: customer.name,
        customerEmail: customer.email,
        total: total,
        itemsCount: resolvedItems.length,
      });
    }

    // ── Create notifications for artisans (product owners) ───────────────────
    const artisanUserIds = [
      ...new Set(
        validItems
          .map((item) => item.product?.artisan?.toString())
          .filter(Boolean)
      ),
    ];

    for (const artisanUserId of artisanUserIds) {
      const artisan = await User.findById(artisanUserId).select("name email");
      const artisanProfile = await ArtisanProfile.findOne({ user: artisanUserId }).select("name");

      // Get items belonging to this artisan
      const artisanProductIds = await Product.find({ artisan: artisanUserId }).select("_id");
      const artisanProductIdsList = artisanProductIds.map(p => p._id.toString());
      const artisanItems = validItems.filter(item =>
        artisanProductIdsList.includes(item.product._id.toString())
      ).map(item => ({
        name: item.product.title,
        quantity: item.quantity,
        price: getProductPrice(item.product)
      }));

      if (artisan) {
        await createNotification({
          recipient: artisan._id,
          type: "new_order",
          title: "Nouvelle Commande Reçue",
          message: `${customer.name} a commandé vos produits`,
          relatedId: order._id,
          relatedModel: "Order",
        });

        // Send email to artisan
        await sendNotificationEmail(artisan.email, "new_order_artisan", {
          artisanName: artisanProfile?.name || artisan.name,
          customerName: customer.name,
          total: total,
          itemsCount: artisanItems.length,
          items: artisanItems,
        });
      }
    }

    res.status(201).json(order);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get ALL orders (admin overview)
// @route   GET /api/orders
// @access  Admin
// ─────────────────────────────────────────
export const getAllOrders = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const total  = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .populate("user", "name email")
      .populate({
        path: "items.product",
        select: "title images price artisan",
        populate: { path: "artisan", select: "name email" },
      })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ orders, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get orders for the logged-in user
// @route   GET /api/orders/mine
// @access  Private
// ─────────────────────────────────────────
export const getMyOrders = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const filter = { user: req.user._id };
    if (status) filter.status = status;

    const total  = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .populate("items.product", "title images price")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ orders, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get orders for the artisan's products
// @route   GET /api/orders/artisan
// @access  Private (vendor)
// ─────────────────────────────────────────
export const getArtisanOrders = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const myProducts = await Product.find({ artisan: req.user._id }).select("_id");
    const productIds = myProducts.map((p) => p._id);

    const filter = { "items.product": { $in: productIds } };
    if (status) filter.status = status;

    const total  = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .populate("user", "name email")
      .populate("items.product", "title images price artisan")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const artisanOrders = orders.map((order) => {
      const data = order.toObject();
      data.items = filterArtisanOrderItems(data.items, req.user._id);
      data.total = calculateOrderItemsSubtotal(data.items);
      return data;
    });

    res.json({ orders: artisanOrders, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get one artisan-scoped order for printing
// @route   GET /api/orders/artisan/:id/print
// @access  Private (vendor)
// ─────────────────────────────────────────
export const getArtisanOrderForPrint = async (req, res) => {
  try {
    if (req.user.role !== "vendor") {
      return res.status(403).json({ message: "Vendor access required" });
    }

    const order = await Order.findById(req.params.id)
      .populate("user", "name email")
      .populate("items.product", "title artisan");

    if (!order) return res.status(404).json({ message: "Order not found" });

    const artisanProfile = await ArtisanProfile.findOne({ user: req.user._id }).populate(
      "user",
      "name"
    );
    const printPayload = createArtisanPrintPayload(order, req.user._id, {
      name: artisanProfile?.user?.name,
      phone: artisanProfile?.phone,
    });
    if (printPayload.items.length === 0) {
      return res.status(404).json({ message: "Order not found" });
    }

    res.json(printPayload);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get all artisan-scoped orders for batch printing
// @route   GET /api/orders/artisan/print-batch
// @access  Private (vendor)
// ─────────────────────────────────────────
export const getArtisanOrdersForPrint = async (req, res) => {
  try {
    if (req.user.role !== "vendor") {
      return res.status(403).json({ message: "Vendor access required" });
    }

    const myProducts = await Product.find({ artisan: req.user._id }).select("_id");
    const productIds = myProducts.map((product) => product._id);
    if (productIds.length === 0) return res.json([]);

    const [orders, artisanProfile] = await Promise.all([
      Order.find({ "items.product": { $in: productIds } })
        .populate("user", "name email")
        .populate("items.product", "title artisan")
        .sort({ createdAt: -1 }),
      ArtisanProfile.findOne({ user: req.user._id }).populate("user", "name"),
    ]);

    const artisanContact = {
      name: artisanProfile?.user?.name,
      phone: artisanProfile?.phone,
    };
    const printOrders = orders
      .map((order) => createArtisanPrintPayload(order, req.user._id, artisanContact))
      .filter((order) => order.items.length > 0);

    return res.json(printOrders);
  } catch (error) {
    console.error("[getArtisanOrdersForPrint]", error);
    return res.status(500).json({ message: "Unable to prepare artisan orders for printing." });
  }
};

// ─────────────────────────────────────────
// @desc    Get a single order by ID
// @route   GET /api/orders/:id
// @access  Private (owner | admin)
// ─────────────────────────────────────────
export const getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate("user", "name email")
      .populate("items.product", "title images price artisan");

    if (!order) return res.status(404).json({ message: "Order not found" });

    const isOwner = order.user._id.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== "admin") {
      return res.status(403).json({ message: "Not authorized" });
    }

    const artisanIds = [...new Set(
      order.items
        .map((item) => item.product?.artisan?.toString())
        .filter(Boolean)
    )];
    const [profiles, users] = artisanIds.length
      ? await Promise.all([
          ArtisanProfile.find({ user: { $in: artisanIds } }).select("user phone").lean(),
          User.find({ _id: { $in: artisanIds } }).select("name").lean(),
        ])
      : [[], []];
    const phonesById = new Map(profiles.map((profile) => [profile.user.toString(), profile.phone]));
    const namesById = new Map(users.map((user) => [user._id.toString(), user.name]));
    const orderData = order.toObject();
    orderData.artisanContacts = artisanIds.map((id) => ({
      name: namesById.get(id),
      phone: phonesById.get(id),
    }));

    res.json(orderData);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Place a new order (direct, no cart)
// @route   POST /api/orders
// @access  Private
// ─────────────────────────────────────────
export const createOrder = async (req, res) => {
  try {
    const { items } = req.body;
    if (!items || items.length === 0) {
      return res.status(400).json({ message: "Order must contain at least one item" });
    }

    let total = 0;
    const resolvedItems = await Promise.all(
      items.map(async ({ product, quantity }) => {
        const p = await Product.findById(product);
        if (!p) throw new Error(`Product ${product} not found`);
        if (!p.isApproved) throw new Error(`Product "${p.title}" is not available`);
        if (p.stock < quantity) throw new Error(`Not enough stock for "${p.title}" (available: ${p.stock})`);
        const price = getProductPrice(p);
        total += price * quantity;
        return { product: p._id, quantity, price };
      })
    );

    const order = await Order.create({
      user: req.user._id,
      items: resolvedItems,
      total,
      shippingFee: 0,
      status: "pending",
    });

    await Promise.all(
      resolvedItems.map(({ product, quantity }) =>
        Product.findByIdAndUpdate(product, { $inc: { stock: -quantity } })
      )
    );

    res.status(201).json(order);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Update order status (full control)
// @route   PATCH /api/orders/:id/status
// @access  Admin | Vendor
// ─────────────────────────────────────────
export const updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;

    // "paid" is removed — reject it if sent directly via API
    const ALLOWED = ["pending", "shipped", "delivered", "cancelled"];
    if (!ALLOWED.includes(status)) {
      return res.status(400).json({ message: `Statut invalide : ${status}` });
    }

    const productPopulate = req.user.role === "vendor"
      ? { path: "items.product", select: "title images artisan" }
      : {
          path: "items.product",
          select: "title images price artisan",
          populate: { path: "artisan", select: "name email" },
        };
    const order = await Order.findById(req.params.id)
      .populate(productPopulate)
      .populate("user", "name email");
    if (!order) return res.status(404).json({ message: "Order not found" });

    if (req.user.role === "vendor") {
      const ownsAProduct = order.items.some(
        (item) => item.product?.artisan?.toString() === req.user._id.toString()
      );
      if (!ownsAProduct) return res.status(403).json({ message: "Not authorized" });
    }

    const oldStatus = order.status;
    order.status = status;
    await order.save();

    // ── Auto-sync artisan monthly revenue on delivery ─────────────────────
    if (status === "delivered") {
      syncRevenueOnDelivered(order); // fire-and-forget, never blocks response
    }

    // ── Send email notification to customer on status change ───────────────
    if (oldStatus !== status && order.user?.email) {
      const statusLabels = {
        pending: "En attente",
        shipped: "Expédié",
        delivered: "Livré",
        cancelled: "Annulé"
      };

      await sendNotificationEmail(order.user.email, "order_status", {
        customerName: order.user.name,
        status: statusLabels[status] || status,
        orderId: order._id.toString().slice(-8).toUpperCase(),
        total: order.total,
        itemsCount: order.items.length
      });
    }

    if (req.user.role === "vendor") {
      const data = order.toObject();
      data.items = filterArtisanOrderItems(data.items, req.user._id);
      data.total = calculateOrderItemsSubtotal(data.items);
      return res.json(data);
    }

    res.json(order);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Cancel an order (owner or admin)
// @route   PATCH /api/orders/:id/cancel
// @access  Private (owner) | Admin
// ─────────────────────────────────────────
export const cancelOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });

    const isOwner = order.user.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== "admin") {
      return res.status(403).json({ message: "Not authorized" });
    }

    if (order.status === "delivered") {
      return res.status(400).json({ message: "Cannot cancel a delivered order" });
    }
    if (order.status === "cancelled") {
      return res.status(400).json({ message: "Order is already cancelled" });
    }

    order.status = "cancelled";
    await order.save();

    // Restore stock
    await Promise.all(
      order.items.map(({ product, quantity }) =>
        Product.findByIdAndUpdate(product, { $inc: { stock: quantity } })
      )
    );

    res.json({ message: "Order cancelled", order });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Permanently delete a cancelled order
// @route   DELETE /api/orders/:id
// @access  Admin
// ─────────────────────────────────────────
export const deleteCancelledOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.status !== "cancelled") {
      return res.status(400).json({ message: "Only cancelled orders can be deleted" });
    }

    await order.deleteOne();
    res.json({ message: "Cancelled order deleted" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};