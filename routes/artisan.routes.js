import express from "express";
import {
  getAllArtisans,
  getArtisanByUserId,
  getMyProfile,
  updateMyPhone,
  upsertMyProfile,
  approveArtisan,
  rejectArtisan,
  deleteArtisan,
  applyAsArtisan,
  getAllApprovedArtisans,
  adminUpdateArtisan,
  setArtisanRank,
} from "../controllers/artisan.controller.js";
import { protect } from "../middlewares/auth.middleware.js";
import { requireAdmin, requireVendor } from "../middlewares/role.middleware.js";
import { upload } from "../middlewares/upload.middleware.js";

const router = express.Router();

// Public — no auth required
router.get("/public", getAllApprovedArtisans);

// Admin — all artisans list
router.get("/", protect, requireAdmin, getAllArtisans);

// Vendor — own profile
router.get("/me", protect, requireVendor, getMyProfile);
router.patch("/me/phone", protect, requireVendor, updateMyPhone);
// ✅ Already correct in your router — just double-check this is what's running:
router.put("/me", protect, requireVendor, upload.fields([
  { name: "profilePhoto", maxCount: 1 },
  { name: "images", maxCount: 8 },
]), upsertMyProfile);

// Any logged-in user — apply as artisan (MUST be before /:id)
router.post("/apply", protect, upload.array("images", 8), applyAsArtisan);

// Admin — approve / reject / update / delete
router.patch("/:idOrSlug/approve", protect, requireAdmin, approveArtisan);
router.patch("/:idOrSlug/reject",  protect, requireAdmin, rejectArtisan);
router.patch("/:idOrSlug/rank",    protect, requireAdmin, setArtisanRank);
router.patch("/:idOrSlug",         protect, requireAdmin, upload.array("images", 8), adminUpdateArtisan);
router.delete("/:idOrSlug",        protect, requireAdmin, deleteArtisan);

// Public profile — MUST be last (supports both userId and slug)
router.get("/:userId", getArtisanByUserId);

export default router;