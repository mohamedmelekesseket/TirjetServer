import express from "express";
import {
  createContactMessage,
  deleteContactMessage,
  getContactMessages,
  updateContactMessageStatus,
} from "../controllers/contact.controller.js";
import { adminOnly, protect } from "../middlewares/auth.middleware.js";
import { contactLimiter } from "../middlewares/rateLimit.middleware.js";

const router = express.Router();

router.post("/", contactLimiter, createContactMessage);
router.get("/", protect, adminOnly, getContactMessages);
router.patch("/:id/status", protect, adminOnly, updateContactMessageStatus);
router.delete("/:id", protect, adminOnly, deleteContactMessage);

export default router;
