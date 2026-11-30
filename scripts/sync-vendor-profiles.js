import mongoose from "mongoose";
import dotenv from "dotenv";
import User from "../models/User.js";
import ArtisanProfile from "../models/ArtisanProfile.js";

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/tirjet";

async function syncVendorProfiles() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("✓ Connected to MongoDB");

    // Find all users with vendor role
    const vendors = await User.find({ role: "vendor" });
    console.log(`\nFound ${vendors.length} users with vendor role`);

    let created = 0;
    let alreadyExists = 0;
    let noUser = 0;

    for (const vendor of vendors) {
      // Check if ArtisanProfile exists for this user
      const existingProfile = await ArtisanProfile.findOne({ user: vendor._id });

      if (existingProfile) {
        console.log(`  ✓ User "${vendor.name}" already has ArtisanProfile`);
        alreadyExists++;
      } else {
        // Create ArtisanProfile
        const newProfile = await ArtisanProfile.create({ user: vendor._id });
        console.log(`  ✅ Created ArtisanProfile for user "${vendor.name}"`);
        created++;
      }
    }

    // Check for orphaned ArtisanProfiles (profiles without corresponding vendor users)
    const profiles = await ArtisanProfile.find({});
    const orphaned = [];

    for (const profile of profiles) {
      const user = await User.findById(profile.user);
      if (!user || user.role !== "vendor") {
        orphaned.push(profile);
      }
    }

    console.log(`\n${"=".repeat(50)}`);
    console.log("SUMMARY:");
    console.log(`  - Total vendor users: ${vendors.length}`);
    console.log(`  - Profiles already existed: ${alreadyExists}`);
    console.log(`  - New profiles created: ${created}`);
    console.log(`  - Orphaned profiles (user not vendor): ${orphaned.length}`);

    if (orphaned.length > 0) {
      console.log(`\n⚠️  Found ${orphaned.length} orphaned ArtisanProfiles:`);
      orphaned.forEach(p => {
        console.log(`    - Profile ID: ${p._id}, User ID: ${p.user}`);
      });
      console.log("\nConsider deleting these orphaned profiles or updating the user's role to vendor.");
    }

    process.exit(0);
  } catch (error) {
    console.error("❌ Error:", error);
    process.exit(1);
  }
}

syncVendorProfiles();
