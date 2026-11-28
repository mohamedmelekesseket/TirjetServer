import mongoose from "mongoose";
import Product from "../models/Product.js";
import ArtisanProfile from "../models/ArtisanProfile.js";
import User from "../models/User.js";
import dotenv from "dotenv";

dotenv.config();

// ─── Slug helper ────────────────────────────────────────────────────────────────
function toSlug(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

// ─── Generate unique slug ───────────────────────────────────────────────────────
async function generateUniqueSlug(baseSlug, Model) {
  let slug = baseSlug;
  let counter = 1;

  while (await Model.findOne({ slug })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  return slug;
}

// ─── Main migration ─────────────────────────────────────────────────────────────
async function migrate() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("✅ Connected to MongoDB");

    // ── Migrate Products ─────────────────────────────────────────────────────
    console.log("\n📦 Migrating Products...");
    const products = await Product.find({ slug: { $exists: false } });

    for (const product of products) {
      const baseSlug = toSlug(product.title);
      const uniqueSlug = await generateUniqueSlug(baseSlug, Product);
      product.slug = uniqueSlug;
      await product.save();
      console.log(`  ✅ Product: ${product.title} → ${uniqueSlug}`);
    }

    console.log(`✅ Migrated ${products.length} products`);

    // ── Migrate Artisans ─────────────────────────────────────────────────────
    console.log("\n👨‍🎨 Migrating Artisans...");
    const artisans = await ArtisanProfile.find().populate("user");

    for (const artisan of artisans) {
      // Use user name for slug
      const baseSlug = artisan.user?.name
        ? toSlug(artisan.user.name)
        : artisan.specialite
        ? toSlug(artisan.specialite)
        : `artisan-${artisan._id}`;

      const uniqueSlug = await generateUniqueSlug(baseSlug, ArtisanProfile);
      // Use updateOne to bypass validation issues
      await ArtisanProfile.updateOne({ _id: artisan._id }, { slug: uniqueSlug });
      console.log(`  ✅ Artisan: ${artisan.user?.name || artisan.specialite} → ${uniqueSlug}`);
    }

    console.log(`✅ Migrated ${artisans.length} artisans`);

    console.log("\n🎉 Migration completed successfully!");
  } catch (error) {
    console.error("❌ Migration failed:", error);
  } finally {
    await mongoose.disconnect();
  }
}

migrate();
