import express from "express";
import {
  uploadCategoryImage,
  getCategories,
  getCategoryById,
  getCategoriesGrouped,
  createCategory,
  updateCategory,
  deleteCategory,
  addSubcategory,
  updateSubcategory,
  deleteSubcategory,
  addSubSubcategory,
  updateSubSubcategory,
  deleteSubSubcategory,
  addLevel4,
  updateLevel4,
  deleteLevel4,
  seedCategories,
} from "../controllers/Category.controller.js";
import { upload } from "../middlewares/upload.middleware.js";
import { protect } from "../middlewares/auth.middleware.js";
import { requireAdmin } from "../middlewares/role.middleware.js";

const router = express.Router();

// ── Static paths FIRST — before any :param routes ─────────────────────────────
router.get("/grouped",       getCategoriesGrouped);
router.post("/seed/defaults", protect, requireAdmin, seedCategories);
router.post("/upload-image", protect, requireAdmin, upload.single("image"), uploadCategoryImage);

// ── Root CRUD ─────────────────────────────────────────────────────────────────
router.get("/",     getCategories);
router.post("/",    protect, requireAdmin, createCategory);
router.get("/:id",  getCategoryById);
router.put("/:id",  protect, requireAdmin, updateCategory);
router.delete("/:id", protect, requireAdmin, deleteCategory);

// ── L2 ────────────────────────────────────────────────────────────────────────
router.post("/:id/subcategories",          protect, requireAdmin, addSubcategory);
router.put("/:id/subcategories/:subId",    protect, requireAdmin, updateSubcategory);
router.delete("/:id/subcategories/:subId", protect, requireAdmin, deleteSubcategory);

// ── L3 ────────────────────────────────────────────────────────────────────────
router.post("/:id/subcategories/:subId/subcategories",             protect, requireAdmin, addSubSubcategory);
router.put("/:id/subcategories/:subId/subcategories/:subSubId",    protect, requireAdmin, updateSubSubcategory);
router.delete("/:id/subcategories/:subId/subcategories/:subSubId", protect, requireAdmin, deleteSubSubcategory);

// ── L4 ────────────────────────────────────────────────────────────────────────
router.post("/:id/subcategories/:subId/subcategories/:subSubId/subcategories",             protect, requireAdmin, addLevel4);
router.put("/:id/subcategories/:subId/subcategories/:subSubId/subcategories/:itemId",      protect, requireAdmin, updateLevel4);
router.delete("/:id/subcategories/:subId/subcategories/:subSubId/subcategories/:itemId",   protect, requireAdmin, deleteLevel4);

export default router;