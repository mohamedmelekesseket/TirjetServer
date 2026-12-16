import ArtisanProfile from "../models/ArtisanProfile.js";
import Product from "../models/Product.js";
import User from "../models/User.js";
import cloudinary from "../config/cloudinary.js";
import fs from "fs";
import { createNotification, getAdminUsers } from "./notification.controller.js";
import { sendNotificationEmail } from "../utils/emailService.js";
import { filterByWhitelist, ARTISAN_PROFILE_WHITELIST } from "../utils/whitelist.js";

// artisan.controller.js

const uploadFromBuffer = (buffer) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "artisana/artisans",
        transformation: [{ quality: "auto", fetch_format: "auto" }],
      },
      (error, result) => {
        if (error) reject(error);
        else resolve(result.secure_url);
      }
    );
    stream.end(buffer);
  });

const uploadImage = async (fileOrPath) => {
  // Called with a multer file object (memoryStorage)
  if (fileOrPath?.buffer) {
    return uploadFromBuffer(fileOrPath.buffer);
  }
  // Called with a disk path (diskStorage)
  if (typeof fileOrPath === "string") {
    const result = await cloudinary.uploader.upload(fileOrPath, {
      folder: "artisana/artisans",
      transformation: [{ quality: "auto", fetch_format: "auto" }],
    });
    if (fs.existsSync(fileOrPath)) fs.unlinkSync(fileOrPath);
    return result.secure_url;
  }
  throw new Error("uploadImage: invalid argument");
};

export const getAllArtisans = async (req, res) => {
  try {
    const { approved, search } = req.query;
    const filter = {};
    if (approved === "true")  filter.isApproved = true;
    if (approved === "false") filter.isApproved = false;

    const artisans = await ArtisanProfile.find(filter)
      .populate("user", "name email image status createdAt")
      .sort({ rank: 1, createdAt: -1 });

    // If search is provided, filter the results
    if (search) {
      const searchLower = search.toLowerCase();
      const filtered = artisans.filter(a => {
        const userName = a.user?.name?.toLowerCase() || "";
        const userEmail = a.user?.email?.toLowerCase() || "";
        const region = a.region?.toLowerCase() || "";
        const specialite = a.specialite?.toLowerCase() || "";
        return userName.includes(searchLower) ||
               userEmail.includes(searchLower) ||
               region.includes(searchLower) ||
               specialite.includes(searchLower);
      });
      res.json({ artisans: filtered, total: filtered.length });
    } else {
      res.json({ artisans, total: artisans.length });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getArtisanByUserId = async (req, res) => {
  try {
    const { userId } = req.params;

    // Try to find by slug first, then by userId
    let artisan = await ArtisanProfile.findOne({ slug: userId })
      .populate("user", "-password")
      .lean();

    // If not found by slug, try by userId
    if (!artisan) {
      artisan = await ArtisanProfile.findOne({ user: userId })
        .populate("user", "-password")
        .lean();
    }

    if (!artisan) {
      const user = await User.findById(userId).select("-password").lean();
      if (!user) return res.status(404).json({ message: "Artisan introuvable." });

      artisan = {
        _id: null,
        user,
        phone: null,
        region: null,
        city: null,
        specialite: null,
        description: null,
        instagram: null,
        facebook: null,
        tiktok: null,
        website: null,
        experience: null,
        languages: [],
        tags: [],
        images: [],
        isApproved: false,
        isPremium: false,
        notes: null,
        createdAt: user.createdAt,
      };
    }

    // Use the actual user ID from the artisan's user field, not the param
    const actualUserId = artisan.user?._id || userId;

    const products = await Product.find({
      artisan: actualUserId,
      isApproved: true,
      stock: { $gt: 0 },
    })
      .select("title description price solde images category stock slug")
      .lean();

    return res.json({ ...artisan, products });
  } catch (error) {
    console.error("[getArtisanByUserId]", error);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

export const getMyProfile = async (req, res) => {
  try {
    const artisan = await ArtisanProfile.findOne({ user: req.user._id }).populate(
      "user",
      "name email image"
    );
    if (!artisan) return res.status(404).json({ message: "Profile not found" });
    res.json(artisan);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateMyPhone = async (req, res) => {
  try {
    const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
    const digits = phone.replace(/\D/g, "");
    if (
      phone.length > 32 ||
      digits.length < 6 ||
      digits.length > 15 ||
      !/^\+?[\d\s().-]+$/.test(phone)
    ) {
      return res.status(400).json({ message: "Veuillez saisir un numéro de téléphone valide." });
    }

    const artisan = await ArtisanProfile.findOneAndUpdate(
      { user: req.user._id },
      { $set: { phone } },
      { returnDocument: "after", runValidators: true }
    );
    if (!artisan) return res.status(404).json({ message: "Profil artisan introuvable." });

    res.json({ phone: artisan.phone });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const upsertMyProfile = async (req, res) => {
  try {
    const filteredBody = filterByWhitelist(req.body, ARTISAN_PROFILE_WHITELIST);

    const update = {
      ...filteredBody,
      languages: Array.isArray(filteredBody.languages) 
        ? filteredBody.languages 
        : filteredBody.languages?.split(",").map(s => s.trim()),
      tags:      Array.isArray(filteredBody.tags)      
        ? filteredBody.tags      
        : filteredBody.tags?.split(",").map(s => s.trim()),
    };

    const profileFile = req.files?.profilePhoto?.[0];
    if (profileFile) {
      // Works with both memoryStorage (buffer) and diskStorage (path)
      update.profilePhoto = await uploadImage(profileFile.buffer ? profileFile : profileFile.path);
    }

    const galleryFiles = req.files?.images;
    if (galleryFiles?.length > 0) {
      update.images = await Promise.all(
        galleryFiles.map(f => uploadImage(f.buffer ? f : f.path))
      );
    }

    const artisan = await ArtisanProfile.findOneAndUpdate(
      { user: req.user._id },
      { $set: update },
      { returnDocument: "after", upsert: true }   // also fixes the mongoose warning
    ).populate("user", "name email image");

    // ── Create notification for admins when artisan updates profile ─────────────
    const admins = await getAdminUsers();
    const user = await User.findById(req.user._id).select("name email");

    for (const admin of admins) {
      await createNotification({
        recipient: admin._id,
        type: "artisan_update",
        title: "Mise à jour Artisan",
        message: `${user.name} a mis à jour son profil artisan`,
        relatedId: artisan._id,
        relatedModel: "ArtisanProfile",
      });
    }

    res.json(artisan);
  } catch (error) {
    console.error("[upsertMyProfile]", error);
    res.status(500).json({ message: error.message });
  }
};
export const approveArtisan = async (req, res) => {
  try {
    const identifier = req.params.idOrSlug;
    const artisan = await ArtisanProfile.findOne({ slug: identifier }) || await ArtisanProfile.findById(identifier);
    if (!artisan) return res.status(404).json({ message: "Artisan not found" });

    artisan.isApproved = true;
    await artisan.save();
    await User.findByIdAndUpdate(artisan.user, { role: "vendor", status: "active" });

    res.json({ message: "Artisan approved successfully", artisan });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const rejectArtisan = async (req, res) => {
  try {
    const identifier = req.params.idOrSlug;
    const artisan = await ArtisanProfile.findOne({ slug: identifier }) || await ArtisanProfile.findById(identifier);
    if (!artisan) return res.status(404).json({ message: "Artisan not found" });

    artisan.isApproved = false;
    await artisan.save();
    await User.findByIdAndUpdate(artisan.user, { status: "blocked" });

    res.json({ message: "Artisan rejected/suspended", artisan });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteArtisan = async (req, res) => {
  try {
    const identifier = req.params.idOrSlug;
    const artisan = await ArtisanProfile.findOne({ slug: identifier }) || await ArtisanProfile.findById(identifier);
    if (!artisan) return res.status(404).json({ message: "Artisan not found" });

    await artisan.deleteOne();
    res.json({ message: "Artisan profile deleted" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const applyAsArtisan = async (req, res) => {
  try {
    const { phone, region, city, specialite, description } = req.body;

    const existing = await ArtisanProfile.findOne({ user: req.user._id });
    if (existing) {
      return res.status(400).json({ message: "You already submitted an application" });
    }

    let images = [];
    if (req.files && req.files.length > 0) {
      images = await Promise.all(req.files.map((f) => uploadImage(f.path)));
    }

    const profile = await ArtisanProfile.create({
      user: req.user._id,
      phone,
      region,
      city,
      specialite,
      description,
      images,
      isApproved: false,
    });

    // ── Create notification for admins ───────────────────────────────────────
    const admins = await getAdminUsers();
    const user = await User.findById(req.user._id).select("name email");
    
    for (const admin of admins) {
      await createNotification({
        recipient: admin._id,
        type: "artisan_request",
        title: "Nouvelle Demande Artisan",
        message: `${user.name} a soumis une demande pour devenir artisan`,
        relatedId: profile._id,
        relatedModel: "ArtisanProfile",
      });

      // Send email to admin
      await sendNotificationEmail(admin.email, "artisan_request", {
        userName: user.name,
        userEmail: user.email,
        specialite,
        region,
        city,
      });
    }

    res.status(201).json({ message: "Application submitted successfully", profile });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllApprovedArtisans = async (req, res) => {
  try {
    const artisans = await ArtisanProfile.find({ isApproved: true })
      .populate("user", "name image")
      // ranked artisans (rank: 1, 2, 3…) come first; unranked (null) come last
      .sort({ rank: 1, createdAt: -1 });
    res.json(artisans);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const adminUpdateArtisan = async (req, res) => {
  try {
    const filteredBody = filterByWhitelist(req.body, ARTISAN_PROFILE_WHITELIST);
    const update = { ...filteredBody };

    if (req.files && req.files.length > 0) {
      update.images = await Promise.all(req.files.map((f) => uploadImage(f.path)));
    }

    const identifier = req.params.idOrSlug;
    const artisan = await ArtisanProfile.findOne({ slug: identifier }) || await ArtisanProfile.findById(identifier);
    if (!artisan) return res.status(404).json({ message: "Artisan not found" });

    const updated = await ArtisanProfile.findByIdAndUpdate(
      artisan._id,
      { $set: update },
      { new: true, runValidators: false }
    ).populate("user", "name email image status createdAt");

    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * PATCH /api/artisans/:idOrSlug/rank
 * Body: { rank: 1 }        → set rank
 *       { rank: null }     → remove rank (unranked)
 *
 * Admin only — protect this route with your isAdmin middleware.
 */
export const setArtisanRank = async (req, res) => {
  try {
    const { rank } = req.body;

    // Validate: must be a positive integer or null
    if (rank !== null && (!Number.isInteger(rank) || rank < 1)) {
      return res.status(400).json({
        message: "rank must be a positive integer (1, 2, 3…) or null to remove it.",
      });
    }

    const identifier = req.params.idOrSlug;
    const artisan = await ArtisanProfile.findOne({ slug: identifier }) || await ArtisanProfile.findById(identifier);
    if (!artisan) return res.status(404).json({ message: "Artisan not found" });

    // If assigning a rank, clear it from any other artisan first (unique ranks)
    if (rank !== null) {
      await ArtisanProfile.updateMany(
        { rank, _id: { $ne: artisan._id } },
        { $set: { rank: null } }
      );
    }

    const updated = await ArtisanProfile.findByIdAndUpdate(
      artisan._id,
      { $set: { rank: rank ?? null } },
      { new: true, runValidators: false }
    ).populate("user", "name email image");

    res.json({ message: `Rank ${rank ?? "removed"} applied.`, artisan: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};