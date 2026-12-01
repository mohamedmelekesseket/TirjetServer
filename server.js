import express from "express";
import dotenv from "dotenv";
dotenv.config();
import cors from "cors";
import helmet from "helmet";
import { createServer } from "http";
import connectDB from "./config/db.js";
import artisanRoutes from "./routes/artisan.routes.js";
import authRoutes from "./routes/auth.routes.js";
import orderRoutes from "./routes/order.routes.js";
import productRoutes from "./routes/product.routes.js";
import userRoutes from "./routes/user.routes.js";
import commentRoutes from "./routes/commentRoutes.js";
import favouriteRoutes from "./routes/Favourite.routes.js";
import categoryRoutes from "./routes/Category.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import maisonRoutes from "./routes/Maisondhote.routes.js";
import cultureAmazighRoutes from "./routes/Cultureamazighroutes.js";
import reservationRoutes from "./routes/reservation.route.js";
import formationAmazighRoutes from "./routes/formationAmazigh.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import artisanAnalyticsRoutes from "./routes/artisanAnalytics.routes.js";
import { apiLimiter } from "./middlewares/rateLimit.middleware.js";

const app = express();

// Running behind nginx: trust the first proxy so req.ip / req.protocol are correct
app.set("trust proxy", 1);

const isProd = process.env.NODE_ENV === "production";

const allowedOrigins = (() => {
  const raw = process.env.CLIENT_URL || "";
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const defaults = [
    "https://tirjet.com",
    "https://www.tirjet.com",
    "https://tirjet-bsu4yr8dx-mohamedmelekessekets-projects.vercel.app",
  ];
  const devOrigins = isProd
    ? []
    : ["http://localhost:3000", "http://localhost:3001"];
  return Array.from(new Set([...parts, ...defaults, ...devOrigins]));
})();

// Apply global rate limiting to all API routes
app.use("/api", apiLimiter);

app.use(helmet({
  crossOriginResourcePolicy: false,
  hsts: isProd ? {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: false
  } : false,
  contentSecurityPolicy: false, // Will be configured separately
  // Add security headers
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "https://fonts.googleapis.com", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'", "https://*.vercel-analytics.com"],
      imgSrc: ["'self'", "data:", "https://res.cloudinary.com", "https://*.cloudinary.com"],
      frameSrc: ["'self'", "https://www.youtube.com", "https://player.vimeo.com"],
      connectSrc: ["'self'", "https://api.cloudinary.com", "https://accounts.google.com", "https://www.facebook.com"],
      fontSrc: ["'self'", "https://fonts.googleapis.com", "https://fonts.gstatic.com"],
    },
  },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  xContentTypeOptions: { nosniff: true },
  xFrameOptions: { action: "sameorigin" },
}));

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error(`CORS blocked origin: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.get("/", (req, res) => {
  res.send("API running...");
});

// Large limit for base64 image uploads and video files
// (nginx needs client_max_body_size 200m as well)
app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ extended: true, limit: "200mb" }));

app.use("/api/artisans", artisanRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/products", productRoutes);
app.use("/api/users", userRoutes);
app.use("/api/products/:id/comments", commentRoutes);
app.use("/api/favourites", favouriteRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/maisons-dhotes", maisonRoutes);
app.use("/api/culture-amazigh", cultureAmazighRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api/formation-amazigh", formationAmazighRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/artisan-analytics", artisanAnalyticsRoutes);

// 404 for unknown routes
app.use((req, res) => {
  res.status(404).json({ message: "Not found" });
});

// Error handler (must be after all routes)
app.use((err, req, res, next) => {
  if (err.message?.startsWith("CORS blocked")) {
    return res.status(403).json({ message: "Origin not allowed" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "Payload too large" });
  }
  console.error(err);
  res.status(err.status || 500).json({ message: "Server error" });
});

const PORT = process.env.PORT || 5000;

const start = async () => {
  await connectDB(); // start listening only after the database is connected

  const server = createServer(app);
  server.timeout = 300_000; // 5 minutes
  server.requestTimeout = 300_000;
  server.headersTimeout = 65_000;
  server.keepAliveTimeout = 61_000; // slightly above nginx's default keepalive (60s)

  server.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
};

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});