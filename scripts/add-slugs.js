import mongoose from "mongoose";
import Product from "../models/Product.js";
import ArtisanProfile from "../models/ArtisanProfile.js";
import User from "../models/User.js";

const MONGO_URI = "mongodb://admin:tirjet2024@127.0.0.1:27017/test?authSource=admin";

// Slug generation function
function toSlug(str) {
  if (!str) return null;
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

async function addSlugs() {
  try {
    // Connect to MongoDB
    await mongoose.connect(MONGO_URI);
    console.log("✓ Connected to MongoDB");

    // ── Add slugs to products ───────────────────────────────────────────────
    console.log("\n--- Processing Products ---");
    const productsWithoutSlug = await Product.find({ slug: { $exists: false } });
    console.log(`Found ${productsWithoutSlug.length} products without slugs`);

    for (const product of productsWithoutSlug) {
      const slug = toSlug(product.title);
      if (slug) {
        // Check for duplicates and append random suffix if needed
        let finalSlug = slug;
        let counter = 1;
        while (await Product.findOne({ slug: finalSlug })) {
          finalSlug = `${slug}-${counter}`;
          counter++;
        }
        product.slug = finalSlug;
        await product.save();
        console.log(`  ✓ Product "${product.title}" -> slug: ${finalSlug}`);
      }
    }

    // ── Add slugs to artisans ───────────────────────────────────────────────
    console.log("\n--- Processing Artisans ---");
    const artisansWithoutSlug = await ArtisanProfile.find({ slug: { $exists: false } })
      .populate("user", "name");
    console.log(`Found ${artisansWithoutSlug.length} artisans without slugs`);

    for (const artisan of artisansWithoutSlug) {
      const slug = toSlug(artisan.user?.name || artisan.specialite || "artisan");
      if (slug) {
        // Check for duplicates and append random suffix if needed
        let finalSlug = slug;
        let counter = 1;
        while (await ArtisanProfile.findOne({ slug: finalSlug })) {
          finalSlug = `${slug}-${counter}`;
          counter++;
        }
        artisan.slug = finalSlug;
        await artisan.save();
        console.log(`  ✓ Artisan "${artisan.user?.name || artisan.specialite}" -> slug: ${finalSlug}`);
      }
    }

    console.log("\n✓ Migration completed successfully!");
    process.exit(0);
  } catch (error) {
    console.error("✗ Migration failed:", error);
    process.exit(1);
  }
}

addSlugs();
