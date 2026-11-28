import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    title:       { type: String, required: true, trim: true },
    slug:        { type: String, unique: true, sparse: true },
    description: { type: String, trim: true },
    price:       { type: Number, required: true },
    solde:       Number,
    images:      [String],

    // ── L1 root category ─────────────────────────────────────────────────────
    category: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "Category",
      required: true,
    },

    // ── L2 → L3 → L4 stored as slug + name pairs ─────────────────────────────
    // Slugs are used for fast filtering; names are denormalised for display
    // without extra population queries.
    subcategoryL2: { slug: String, name: String },
    subcategoryL3: { slug: String, name: String },
    subcategoryL4: { slug: String, name: String },

    // Legacy field kept for backward compat — mirrors subcategoryL2.slug
    subcategory: { slug: String, name: String },

    artisan: {
      type: mongoose.Schema.Types.ObjectId,
      ref:  "User",
    },

    // ── Product attributes for filtering ───────────────────────────────────────
    location:    { type: String, trim: true },  // Region/location of the product
    material:    { type: String, trim: true },  // Material (e.g., Laine, Argile, Cuir)
    dimensions:  { type: String, trim: true },  // Size/dimensions (e.g., "30x40cm", "L")
    colors:      [String],                      // Available colors
    tags:        [String],                      // Flexible tags for categorization

    stock:       { type: Number,  default: 1 },
    isApproved:  { type: Boolean, default: true },
    isHome:      { type: Boolean, default: false },
    isReported:  { type: Boolean, default: false },
    isSuspended: { type: Boolean, default: false },
    views: { type: Number, default: 0 },
    comments: [{ type: mongoose.Schema.Types.ObjectId, ref: "Comment" }],
  },
  { timestamps: true }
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

productSchema.pre("save", async function () {
  if (this.isModified("title")) this.slug = toSlug(this.title);
});

export default mongoose.model("Product", productSchema);