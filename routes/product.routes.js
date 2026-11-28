import express from "express";
import {
  getAllProducts,
  getProductById,
  getMyProducts,
  createProduct,
  updateProduct,
  approveProduct,
  deleteProduct,
  createProductForVendor,
  suspendProduct,
} from "../controllers/product.controller.js";
import { protect } from "../middlewares/auth.middleware.js";
import { requireAdmin, requireVendor } from "../middlewares/role.middleware.js";
import { upload } from "../middlewares/upload.middleware.js";
const router = express.Router();

// GET  /api/products              — public listing with filters
router.get("/", getAllProducts);

// GET  /api/products/mine         — artisan's own products (Vendor)
router.get("/mine", protect, requireVendor, getMyProducts);

// ✅ MOVED UP — must be before any /:id routes
// POST /api/products/admin/for-vendor  — admin creates product on behalf of a vendor
router.post(
  "/admin/for-vendor",
  protect,
  requireAdmin,
  upload.array("images", 8),
  createProductForVendor
);

// GET  /api/products/:idOrSlug   — single product by ID or slug (must come after static routes)
router.get("/:idOrSlug", getProductById);

// POST /api/products              — create product (Vendor)
router.post("/", protect, requireVendor, upload.array("images", 8), createProduct);

// PUT  /api/products/:idOrSlug   — update product (Vendor | Admin)
router.put("/:idOrSlug", protect, upload.array("images", 8), updateProduct);

// PATCH /api/products/:idOrSlug/approve — approve product (Admin)
router.patch("/:idOrSlug/approve", protect, requireAdmin, approveProduct);

// PATCH /api/products/:idOrSlug/suspend  — suspend/unsuspend (Admin)
router.patch("/:idOrSlug/suspend", protect, requireAdmin, suspendProduct);

// DELETE /api/products/:idOrSlug        — delete product (Vendor | Admin)
router.delete("/:idOrSlug", protect, deleteProduct);

export default router;