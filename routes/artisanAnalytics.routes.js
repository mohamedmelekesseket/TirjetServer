import express from "express";
import {
  getArtisanOverview,
  getRevenuePerArtisan,
  getArtisanActivity,
  getArtisanLeaderboard,
  getArtisanPerformance,
  getArtisanAlerts,
} from "../controllers/artisanAnalytics.controller.js";
import { protect } from "../middlewares/auth.middleware.js";
import { requireAdmin } from "../middlewares/role.middleware.js";

const router = express.Router();

// All routes are admin-protected
router.use(protect, requireAdmin);

// Overview stats
router.get("/overview", getArtisanOverview);

// Revenue per artisan with period filter
router.get("/revenue", getRevenuePerArtisan);

// Artisan activity metrics
router.get("/activity", getArtisanActivity);

// Leaderboard with metric and filters
router.get("/leaderboard", getArtisanLeaderboard);

// Individual artisan performance
router.get("/performance/:artisanId", getArtisanPerformance);

// Alerts
router.get("/alerts", getArtisanAlerts);

export default router;
