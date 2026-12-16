import express from "express";
import dotenv from "dotenv";
dotenv.config();
import cors from "cors";
import helmet from "helmet";
import { createServer } from "http";
import connectDB from "./config/db.js";
import artisanRoutes from "./routes/artisan.routes.js";
import contactRoutes from "./routes/contact.routes.js";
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
import cspRoutes from "./routes/csp.routes.js";
import { apiLimiter } from "./middlewares/rateLimit.middleware.js";
import rateLimit from 'express-rate-limit';

const app = express();

// Running behind nginx: trust the first proxy so req.ip / req.protocol are correct
// Configurable via TRUST_PROXY_HOPS env var (default: 1)
app.set("trust proxy", parseInt(process.env.TRUST_PROXY_HOPS) || 1);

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

app.use(helmet({
  crossOriginResourcePolicy: false,
  hsts: isProd ? {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: false
  } : false,
  contentSecurityPolicy: false, // CSP is handled by Next.js client
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  xContentTypeOptions: true,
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

// Debug route to check IP detection (only enabled when DEBUG_IP=true AND not production)
// REMOVE THIS AFTER DEBUGGING
if (process.env.DEBUG_IP === "true" && process.env.NODE_ENV !== "production") {
  app.get("/api/debug-ip", (req, res) => {
    res.json({
      ip: req.ip,
      xff: req.headers["x-forwarded-for"],
      remoteAddress: req.socket.remoteAddress,
    });
  });
}

// Rate limiter for polling endpoints (notifications, analytics)
const pollingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300, // 300 requests per window per IP
  message: { success: false, message: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply polling rate limiting to noisy endpoints
app.use(["/api/notifications", "/api/analytics"], pollingLimiter);

// Apply general rate limiting to all API routes (skips notifications/analytics)
app.use("/api", apiLimiter);

app.get("/", (req, res) => {
  res.send("API running...");
});

// CSP reports are mounted BEFORE the global body parsers so the route's own
// 10KB limit applies to every CSP content type (including application/json,
// which the global 200mb parser would otherwise consume first).
// Note: application/csp-report is handled separately in csp.routes.js with 10KB limit
app.use("/api/csp-report", cspRoutes);

// Large limit for base64 image uploads and video files
// (nginx needs client_max_body_size 200m as well)
app.use(express.json({ limit: "200mb", type: ['application/json'] }));
app.use(express.urlencoded({ extended: true, limit: "200mb" }));

// Strip MongoDB operator keys ($gt, $ne, ...) and dot-notation keys injected
// via query strings or JSON bodies. Express 5 exposes req.query as a
// getter-only property, so the sanitized object is installed with
// Object.defineProperty instead of assignment.
const stripUnsafeKeys = (value) => {
  if (Array.isArray(value)) return value.map(stripUnsafeKeys);
  if (value && typeof value === "object") {
    const cleaned = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith("$") || key.includes(".")) continue;
      cleaned[key] = stripUnsafeKeys(val);
    }
    return cleaned;
  }
  return value;
};
app.use("/api", (req, res, next) => {
  if (req.body && typeof req.body === "object") {
    req.body = stripUnsafeKeys(req.body);
  }
  Object.defineProperty(req, "query", {
    value: stripUnsafeKeys(req.query),
    writable: true,
    configurable: true,
    enumerable: true,
  });
  next();
});

app.use("/api/artisans", artisanRoutes);
app.use("/api/contact", contactRoutes);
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

  // Bind address: defaults to localhost so port 5000 is not publicly exposed.
  // nginx proxies to http://127.0.0.1:5000, so this is the intended production
  // posture. Set HOST=0.0.0.0 only if a direct (non-nginx) client is required.
  const HOST = process.env.HOST || "127.0.0.1";
  server.listen(PORT, HOST, () =>
    console.log(`🚀 Server running on ${HOST}:${PORT}`)
  );
};

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});