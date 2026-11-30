import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from '../models/User.js';
import ArtisanProfile from '../models/ArtisanProfile.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/tirjet';

function toSlug(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

async function syncVendorProfiles() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('✓ Connected to MongoDB');

    const vendors = await User.find({ role: 'vendor' });
    console.log(`\nFound ${vendors.length} users with vendor role`);

    let created = 0;
    let alreadyExists = 0;

    for (const vendor of vendors) {
      const existingProfile = await ArtisanProfile.findOne({ user: vendor._id });

      if (existingProfile) {
        console.log(`  ✓ User "${vendor.name}" already has ArtisanProfile`);
        alreadyExists++;
      } else {
        // Generate slug manually to avoid pre-save hook issues
        let slug = vendor.name ? toSlug(vendor.name) : `artisan-${vendor._id}`;
        
        // Check if slug already exists
        const existingSlug = await ArtisanProfile.findOne({ slug });
        if (existingSlug) {
          slug = `${slug}-${Date.now()}`;
        }

        const newProfile = await ArtisanProfile.create({ 
          user: vendor._id,
          slug: slug
        });
        console.log(`  ✅ Created ArtisanProfile for user "${vendor.name}" with slug: ${slug}`);
        created++;
      }
    }

    console.log(`\n${'='.repeat(50)}`);
    console.log('SUMMARY:');
    console.log(`  - Total vendor users: ${vendors.length}`);
    console.log(`  - Profiles already existed: ${alreadyExists}`);
    console.log(`  - New profiles created: ${created}`);

    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

syncVendorProfiles();
