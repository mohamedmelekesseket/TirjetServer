import express from 'express';
import {
  trackPageView,
  getAnalyticsStats,
  getTopPages,
} from '../controllers/analytics.controller.js';
import { protect, adminOnly } from '../middlewares/auth.middleware.js';

const router = express.Router();

// POST /api/analytics/track — public endpoint for tracking page views
router.post('/track', trackPageView);

// GET /api/analytics/stats — get analytics stats (admin only)
router.get('/stats', protect, adminOnly, getAnalyticsStats);

// GET /api/analytics/pages — get most visited pages (admin only)
router.get('/pages', protect, adminOnly, getTopPages);

export default router;
