import mongoose from "mongoose";
import ContactMessage from "../models/ContactMessage.js";
import { validateContactSubmission } from "../utils/contactMessage.js";

const CONTACT_STATUSES = ["new", "in_progress", "resolved"];

export const createContactMessage = async (req, res) => {
  const validation = validateContactSubmission(req.body);
  if (validation.error) {
    return res.status(400).json({ message: validation.error });
  }

  try {
    await ContactMessage.create(validation.value);
    return res.status(201).json({
      message: "Your message has been sent to the Tirjet team. The team will review it in the dashboard.",
    });
  } catch (error) {
    console.error("[createContactMessage]", error);
    return res.status(500).json({
      message: "We couldn't send your message right now. Please try again later.",
    });
  }
};

export const getContactMessages = async (req, res) => {
  try {
    const messages = await ContactMessage.find()
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return res.json({ messages });
  } catch (error) {
    console.error("[getContactMessages]", error);
    return res.status(500).json({ message: "Unable to load contact messages." });
  }
};

export const updateContactMessageStatus = async (req, res) => {
  const status = req.body?.status;
  if (!CONTACT_STATUSES.includes(status)) {
    return res.status(400).json({ message: "Invalid contact message status." });
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Invalid contact message ID." });
  }

  try {
    const message = await ContactMessage.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { new: true, runValidators: true }
    );
    if (!message) return res.status(404).json({ message: "Contact message not found." });
    return res.json(message);
  } catch (error) {
    console.error("[updateContactMessageStatus]", error);
    return res.status(500).json({ message: "Unable to update contact message status." });
  }
};

export const deleteContactMessage = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Invalid contact message ID." });
  }

  try {
    const message = await ContactMessage.findByIdAndDelete(req.params.id);
    if (!message) return res.status(404).json({ message: "Contact message not found." });
    return res.json({ message: "Contact message deleted." });
  } catch (error) {
    console.error("[deleteContactMessage]", error);
    return res.status(500).json({ message: "Unable to delete contact message." });
  }
};
