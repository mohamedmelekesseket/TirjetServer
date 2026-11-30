import mongoose from "mongoose";

const revenueEntrySchema = new mongoose.Schema(
  {
    month:  { type: Number, required: true, min: 1, max: 12 }, // 1–12
    year:   { type: Number, required: true },
    amount: { type: Number, default: 0 },
    notes:  { type: String, default: "" },
  },
  { _id: false }
);

const artisanSchema = new mongoose.Schema(
  {
    user:         { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    slug:         { type: String, unique: true, sparse: true },
    profilePhoto: { type: String, default: "" },
    phone:        String,
    region:       String,
    city:         String,
    rank:         { type: Number, default: null },
    specialite:   String,
    description:  String,
    instagram:    { type: String, default: "" },
    facebook:     { type: String, default: "" },
    tiktok:       { type: String, default: "" },
    website:      { type: String, default: "" },
    experience:   Number,
    languages:    [String],
    tags:         [String],
    extra:        { type: mongoose.Schema.Types.Mixed, default: {} },
    images:       [String],
    isApproved:   { type: Boolean, default: false },
    isPremium:    { type: Boolean, default: false },
    notes:        String,
    revenus:      { type: [revenueEntrySchema], default: [] }, // ← changed
  },
  { timestamps: true, strict: false }
);

// ─── Auto-slug ────────────────────────────────────────────────────────────────
function toSlug(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

artisanSchema.pre("save", async function (next) {
  // Generate slug from associated user's name if not already set
  if (!this.slug && this.user) {
    try {
      const User = mongoose.model("User");
      const user = await User.findById(this.user).select("name");
      if (user && user.name) {
        this.slug = toSlug(user.name);
      } else if (this.specialite) {
        // Fallback to specialite if user not found
        this.slug = toSlug(this.specialite);
      }
    } catch (err) {
      // If user lookup fails, use specialite as fallback
      if (this.specialite) {
        this.slug = toSlug(this.specialite);
      }
    }
  }
  next();
});

export default mongoose.model("ArtisanProfile", artisanSchema);