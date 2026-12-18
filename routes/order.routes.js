import express from "express";
import {
  getAllOrders,
  getMyOrders,
  getArtisanOrders,
  getArtisanOrderForPrint,
  getArtisanOrdersForPrint,
  getOrderById,
  createOrder,
  updateOrderStatus,
  cancelOrder,
  deleteCancelledOrder,
  checkoutFromCart,
} from "../controllers/order.controller.js";
import { protect, adminOnly } from "../middlewares/auth.middleware.js";

const router = express.Router();

router.get("/mine",    protect, getMyOrders);
router.get("/artisan", protect, getArtisanOrders);
router.get("/artisan/print-batch", protect, getArtisanOrdersForPrint);
router.get("/artisan/:id/print", protect, getArtisanOrderForPrint);
router.get("/:id",     protect, getOrderById);
router.get("/",        protect, adminOnly, getAllOrders);

router.post("/checkout", protect, checkoutFromCart);
router.post("/",         protect, createOrder);

router.patch("/:id/status", protect, updateOrderStatus);
router.patch("/:id/cancel", protect, cancelOrder);
router.delete("/:id", protect, adminOnly, deleteCancelledOrder);

export default router;