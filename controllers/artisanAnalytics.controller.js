import ArtisanProfile from "../models/ArtisanProfile.js";
import Product from "../models/Product.js";
import Order from "../models/Order.js";
import User from "../models/User.js";

// ─────────────────────────────────────────
// Helper: Get date range for period
// ─────────────────────────────────────────
function getDateRange(period) {
  const now = new Date();
  const start = new Date();
  const end = new Date();

  switch (period) {
    case "24h":
      start.setHours(start.getHours() - 24);
      break;
    case "7d":
      start.setDate(start.getDate() - 7);
      break;
    case "30d":
      start.setDate(start.getDate() - 30);
      break;
    case "12m":
      start.setFullYear(start.getFullYear() - 1);
      break;
    case "all":
      start.setFullYear(1970);
      break;
    default:
      start.setDate(start.getDate() - 7);
  }

  return { start, end };
}

// ─────────────────────────────────────────
// Helper: Get month ranges for comparison
// ─────────────────────────────────────────
function getMonthRanges() {
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
  const prevYear = currentMonth === 0 ? currentYear - 1 : currentYear;

  const currentStart = new Date(currentYear, currentMonth, 1);
  const currentEnd = new Date(currentYear, currentMonth + 1, 1);
  const prevStart = new Date(prevYear, prevMonth, 1);
  const prevEnd = new Date(prevYear, prevMonth + 1, 1);

  return { currentStart, currentEnd, prevStart, prevEnd };
}

// ─────────────────────────────────────────
// @desc    Get artisan overview stats
// @route   GET /api/artisan-analytics/overview
// @access  Admin
// ─────────────────────────────────────────
export const getArtisanOverview = async (req, res) => {
  try {
    // Total artisans
    const totalArtisans = await ArtisanProfile.countDocuments();

    // Active/inactive artisans (based on isApproved)
    const activeArtisans = await ArtisanProfile.countDocuments({ isApproved: true });
    const inactiveArtisans = totalArtisans - activeArtisans;

    // Total revenue from delivered orders
    const revenueResult = await Order.aggregate([
      { $match: { status: "delivered" } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$total" },
          totalOrders: { $sum: 1 },
        },
      },
    ]);
    const totalRevenue = revenueResult[0]?.totalRevenue || 0;
    const totalOrders = revenueResult[0]?.totalOrders || 0;

    // Total products
    const totalProducts = await Product.countDocuments();

    // Average revenue per artisan
    const avgRevenuePerArtisan = activeArtisans > 0 ? totalRevenue / activeArtisans : 0;

    res.json({
      totalArtisans,
      activeArtisans,
      inactiveArtisans,
      totalRevenue,
      totalOrders,
      totalProducts,
      avgRevenuePerArtisan,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get revenue per artisan with period filter
// @route   GET /api/artisan-analytics/revenue
// @access  Admin
// ─────────────────────────────────────────
export const getRevenuePerArtisan = async (req, res) => {
  try {
    const { period = "7d", page = 1, limit = 20 } = req.query;
    const { start, end } = getDateRange(period);

    // Get all artisans with their user info
    const artisans = await ArtisanProfile.find()
      .populate("user", "name email image")
      .lean();

    // Calculate revenue for each artisan using aggregation
    const artisanRevenue = await Promise.all(
      artisans.map(async (artisan) => {
        const artisanUserId = artisan.user?._id;

        if (!artisanUserId) {
          return {
            artisanId: artisan._id,
            artisanName: artisan.user?.name || "Unknown",
            artisanEmail: artisan.user?.email || "",
            artisanImage: artisan.user?.image || "",
            grossSales: 0,
            refunds: 0,
            netSales: 0,
            orders: 0,
            avgOrderValue: 0,
            revenueGrowth: 0,
          };
        }

        // Get all products for this artisan
        const artisanProducts = await Product.find({ artisan: artisanUserId }).select("_id").lean();
        const productIds = artisanProducts.map((p) => p._id);

        if (productIds.length === 0) {
          return {
            artisanId: artisan._id,
            artisanName: artisan.user?.name || "Unknown",
            artisanEmail: artisan.user?.email || "",
            artisanImage: artisan.user?.image || "",
            grossSales: 0,
            refunds: 0,
            netSales: 0,
            orders: 0,
            avgOrderValue: 0,
            revenueGrowth: 0,
          };
        }

        // Calculate revenue for the period (delivered orders only)
        const [revenueData] = await Order.aggregate([
          {
            $match: {
              "items.product": { $in: productIds },
              status: "delivered",
              createdAt: { $gte: start, $lt: end },
            },
          },
          { $unwind: "$items" },
          { $match: { "items.product": { $in: productIds } } },
          {
            $group: {
              _id: null,
              grossSales: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
              orders: { $sum: 1 },
            },
          },
        ]);

        const grossSales = revenueData?.grossSales || 0;
        const orders = revenueData?.orders || 0;
        const avgOrderValue = orders > 0 ? grossSales / orders : 0;

        // Calculate revenue growth (compare with previous period)
        const { currentStart, currentEnd, prevStart, prevEnd } = getMonthRanges();
        const [currentRevenue] = await Order.aggregate([
          {
            $match: {
              "items.product": { $in: productIds },
              status: "delivered",
              createdAt: { $gte: currentStart, $lt: currentEnd },
            },
          },
          { $unwind: "$items" },
          { $match: { "items.product": { $in: productIds } } },
          {
            $group: {
              _id: null,
              total: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
            },
          },
        ]);

        const [prevRevenue] = await Order.aggregate([
          {
            $match: {
              "items.product": { $in: productIds },
              status: "delivered",
              createdAt: { $gte: prevStart, $lt: prevEnd },
            },
          },
          { $unwind: "$items" },
          { $match: { "items.product": { $in: productIds } } },
          {
            $group: {
              _id: null,
              total: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
            },
          },
        ]);

        const currentTotal = currentRevenue?.total || 0;
        const prevTotal = prevRevenue?.total || 0;
        const revenueGrowth = prevTotal > 0 ? ((currentTotal - prevTotal) / prevTotal) * 100 : 0;

        return {
          artisanId: artisan._id,
          artisanName: artisan.user?.name || "Unknown",
          artisanEmail: artisan.user?.email || "",
          artisanImage: artisan.user?.image || "",
          grossSales,
          refunds: 0, // No refund mechanism in current schema
          netSales: grossSales,
          orders,
          avgOrderValue,
          revenueGrowth,
        };
      })
    );

    // Sort by revenue descending
    artisanRevenue.sort((a, b) => b.grossSales - a.grossSales);

    // Pagination
    const total = artisanRevenue.length;
    const startIndex = (page - 1) * limit;
    const paginatedData = artisanRevenue.slice(startIndex, startIndex + Number(limit));

    res.json({
      data: paginatedData,
      total,
      page: Number(page),
      pages: Math.ceil(total / limit),
      period,
    });
  } catch (error) {
    console.error("[getRevenuePerArtisan]", error);
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get artisan activity metrics
// @route   GET /api/artisan-analytics/activity
// @access  Admin
// ─────────────────────────────────────────
export const getArtisanActivity = async (req, res) => {
  try {
    const artisans = await ArtisanProfile.find()
      .populate("user", "name email image")
      .lean();

    const activityData = await Promise.all(
      artisans.map(async (artisan) => {
        const artisanUserId = artisan.user?._id;

        if (!artisanUserId) {
          return {
            artisanId: artisan._id,
            artisanName: artisan.user?.name || "Unknown",
            artisanEmail: artisan.user?.email || "",
            artisanImage: artisan.user?.image || "",
            totalProducts: 0,
            approvedProducts: 0,
            pendingProducts: 0,
            rejectedProducts: 0,
            activeProducts: 0,
            productsThisMonth: 0,
            lastUploadDate: null,
            monthlyUploadFrequency: 0,
            totalProductViews: 0,
          };
        }

        // Product counts
        const totalProducts = await Product.countDocuments({ artisan: artisanUserId });
        const approvedProducts = await Product.countDocuments({ artisan: artisanUserId, isApproved: true });
        const pendingProducts = await Product.countDocuments({ artisan: artisanUserId, isApproved: false });
        const rejectedProducts = 0; // No rejected status in schema, using !isApproved as pending
        const activeProducts = await Product.countDocuments({
          artisan: artisanUserId,
          isApproved: true,
          stock: { $gt: 0 },
        });

        // Products uploaded this month
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const productsThisMonth = await Product.countDocuments({
          artisan: artisanUserId,
          createdAt: { $gte: monthStart },
        });

        // Last upload date
        const lastProduct = await Product.findOne({ artisan: artisanUserId })
          .sort({ createdAt: -1 })
          .select("createdAt")
          .lean();
        const lastUploadDate = lastProduct?.createdAt || null;

        // Monthly upload frequency (average uploads per month over last 6 months)
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
        const uploadsLast6Months = await Product.countDocuments({
          artisan: artisanUserId,
          createdAt: { $gte: sixMonthsAgo },
        });
        const monthlyUploadFrequency = uploadsLast6Months / 6;

        // Total product views (sum of views field)
        const viewsResult = await Product.aggregate([
          { $match: { artisan: artisanUserId } },
          {
            $group: {
              _id: null,
              totalViews: { $sum: "$views" },
            },
          },
        ]);
        const totalProductViews = viewsResult[0]?.totalViews || 0;

        return {
          artisanId: artisan._id,
          artisanName: artisan.user?.name || "Unknown",
          artisanEmail: artisan.user?.email || "",
          artisanImage: artisan.user?.image || "",
          totalProducts,
          approvedProducts,
          pendingProducts,
          rejectedProducts,
          activeProducts,
          productsThisMonth,
          lastUploadDate,
          monthlyUploadFrequency,
          totalProductViews,
        };
      })
    );

    res.json({ data: activityData });
  } catch (error) {
    console.error("[getArtisanActivity]", error);
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get artisan leaderboard
// @route   GET /api/artisan-analytics/leaderboard
// @access  Admin
// ─────────────────────────────────────────
export const getArtisanLeaderboard = async (req, res) => {
  try {
    const { metric = "revenue", period = "7d", category, page = 1, limit = 20 } = req.query;
    const { start, end } = getDateRange(period);

    const artisans = await ArtisanProfile.find()
      .populate("user", "name email image")
      .lean();

    // Filter by category if specified
    let filteredArtisans = artisans;
    if (category) {
      const artisanIdsInCategory = await Product.distinct("artisan", { category });
      filteredArtisans = artisans.filter((a) =>
        artisanIdsInCategory.includes(a.user?._id?.toString())
      );
    }

    const leaderboardData = await Promise.all(
      filteredArtisans.map(async (artisan) => {
        const artisanUserId = artisan.user?._id;

        if (!artisanUserId) {
          return {
            artisanId: artisan._id,
            artisanName: artisan.user?.name || "Unknown",
            artisanEmail: artisan.user?.email || "",
            artisanImage: artisan.user?.image || "",
            artisanSpecialite: artisan.specialite || "",
            artisanRegion: artisan.region || "",
            revenue: 0,
            orders: 0,
            products: 0,
            uploads: 0,
            views: 0,
            conversionRate: 0,
          };
        }

        // Get products for this artisan
        const artisanProducts = await Product.find({ artisan: artisanUserId }).select("_id views").lean();
        const productIds = artisanProducts.map((p) => p._id);
        const totalViews = artisanProducts.reduce((sum, p) => sum + (p.views || 0), 0);

        // Revenue and orders for period
        const [revenueData] = await Order.aggregate([
          {
            $match: {
              "items.product": { $in: productIds },
              status: "delivered",
              createdAt: { $gte: start, $lt: end },
            },
          },
          { $unwind: "$items" },
          { $match: { "items.product": { $in: productIds } } },
          {
            $group: {
              _id: null,
              revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
              orders: { $sum: 1 },
            },
          },
        ]);

        const revenue = revenueData?.revenue || 0;
        const orders = revenueData?.orders || 0;

        // Total products
        const products = await Product.countDocuments({ artisan: artisanUserId });

        // Uploads this month
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const uploads = await Product.countDocuments({
          artisan: artisanUserId,
          createdAt: { $gte: monthStart },
        });

        // Conversion rate (orders / views * 100)
        const conversionRate = totalViews > 0 ? (orders / totalViews) * 100 : 0;

        return {
          artisanId: artisan._id,
          artisanName: artisan.user?.name || "Unknown",
          artisanEmail: artisan.user?.email || "",
          artisanImage: artisan.user?.image || "",
          artisanSpecialite: artisan.specialite || "",
          artisanRegion: artisan.region || "",
          revenue,
          orders,
          products,
          uploads,
          views: totalViews,
          conversionRate,
        };
      })
    );

    // Sort by selected metric
    leaderboardData.sort((a, b) => b[metric] - a[metric]);

    // Add rank
    leaderboardData.forEach((item, index) => {
      item.rank = index + 1;
    });

    // Pagination
    const total = leaderboardData.length;
    const startIndex = (page - 1) * limit;
    const paginatedData = leaderboardData.slice(startIndex, startIndex + Number(limit));

    res.json({
      data: paginatedData,
      total,
      page: Number(page),
      pages: Math.ceil(total / limit),
      metric,
      period,
    });
  } catch (error) {
    console.error("[getArtisanLeaderboard]", error);
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get individual artisan performance
// @route   GET /api/artisan-analytics/performance/:artisanId
// @access  Admin
// ─────────────────────────────────────────
export const getArtisanPerformance = async (req, res) => {
  try {
    const { artisanId } = req.params;
    const { period = "7d" } = req.query;
    const { start, end } = getDateRange(period);

    // Get artisan profile
    const artisan = await ArtisanProfile.findById(artisanId)
      .populate("user", "name email image")
      .lean();

    if (!artisan) {
      return res.status(404).json({ message: "Artisan not found" });
    }

    const artisanUserId = artisan.user?._id;
    if (!artisanUserId) {
      return res.status(404).json({ message: "Artisan user not found" });
    }

    // Get products for this artisan
    const artisanProducts = await Product.find({ artisan: artisanUserId })
      .select("_id title price views createdAt images category")
      .populate("category", "name slug")
      .lean();
    const productIds = artisanProducts.map((p) => p._id);

    // Revenue over time (daily/weekly/monthly based on period)
    const revenueOverTime = await Order.aggregate([
      {
        $match: {
          "items.product": { $in: productIds },
          status: "delivered",
          createdAt: { $gte: start, $lt: end },
        },
      },
      { $unwind: "$items" },
      { $match: { "items.product": { $in: productIds } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: period === "24h" ? "%Y-%m-%d %H:00" : "%Y-%m-%d",
              date: "$createdAt",
            },
          },
          revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // Upload history (products created per month)
    const uploadHistory = await Product.aggregate([
      { $match: { artisan: artisanUserId } },
      {
        $group: {
          _id: {
            year: { $year: "$createdAt" },
            month: { $month: "$createdAt" },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);

    // Popular products (by views)
    const popularProducts = [...artisanProducts]
      .sort((a, b) => (b.views || 0) - (a.views || 0))
      .slice(0, 10)
      .map((p) => ({
        productId: p._id,
        title: p.title,
        views: p.views || 0,
        price: p.price,
        category: p.category?.name || "",
        image: p.images?.[0] || "",
      }));

    // Best-selling products (by revenue)
    const bestSellingProducts = await Order.aggregate([
      {
        $match: {
          "items.product": { $in: productIds },
          status: "delivered",
        },
      },
      { $unwind: "$items" },
      { $match: { "items.product": { $in: productIds } } },
      {
        $group: {
          _id: "$items.product",
          totalRevenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
          totalQuantity: { $sum: "$items.quantity" },
        },
      },
      { $sort: { totalRevenue: -1 } },
      { $limit: 10 },
    ]);

    // Enrich best-selling products with details
    const enrichedBestSelling = await Promise.all(
      bestSellingProducts.map(async (item) => {
        const product = artisanProducts.find((p) => p._id.toString() === item._id.toString());
        return {
          productId: item._id,
          title: product?.title || "Unknown",
          totalRevenue: item.totalRevenue,
          totalQuantity: item.totalQuantity,
          price: product?.price || 0,
          category: product?.category?.name || "",
          image: product?.images?.[0] || "",
        };
      })
    );

    // Monthly performance
    const monthlyPerformance = await Order.aggregate([
      {
        $match: {
          "items.product": { $in: productIds },
          status: "delivered",
        },
      },
      { $unwind: "$items" },
      { $match: { "items.product": { $in: productIds } } },
      {
        $group: {
          _id: {
            year: { $year: "$createdAt" },
            month: { $month: "$createdAt" },
          },
          revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
          orders: { $sum: 1 },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);

    // Conversion rate
    const totalViews = artisanProducts.reduce((sum, p) => sum + (p.views || 0), 0);
    const totalOrders = await Order.countDocuments({
      "items.product": { $in: productIds },
      status: "delivered",
    });
    const conversionRate = totalViews > 0 ? (totalOrders / totalViews) * 100 : 0;

    res.json({
      artisan: {
        id: artisan._id,
        name: artisan.user?.name,
        email: artisan.user?.email,
        image: artisan.user?.image,
        specialite: artisan.specialite,
        region: artisan.region,
      },
      period,
      revenueOverTime,
      uploadHistory,
      popularProducts,
      bestSellingProducts: enrichedBestSelling,
      monthlyPerformance,
      conversionRate,
      totalViews,
      totalOrders,
    });
  } catch (error) {
    console.error("[getArtisanPerformance]", error);
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get artisan alerts
// @route   GET /api/artisan-analytics/alerts
// @access  Admin
// ─────────────────────────────────────────
export const getArtisanAlerts = async (req, res) => {
  try {
    const artisans = await ArtisanProfile.find()
      .populate("user", "name email image")
      .lean();

    const alerts = [];

    for (const artisan of artisans) {
      const artisanUserId = artisan.user?._id;
      if (!artisanUserId) continue;

      const artisanName = artisan.user?.name || "Unknown";
      const artisanEmail = artisan.user?.email || "";
      const artisanImage = artisan.user?.image || "";

      // Alert 1: No uploads for 60 days
      const sixtyDaysAgo = new Date();
      sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
      const lastProduct = await Product.findOne({ artisan: artisanUserId })
        .sort({ createdAt: -1 })
        .select("createdAt")
        .lean();
      if (lastProduct && new Date(lastProduct.createdAt) < sixtyDaysAgo) {
        alerts.push({
          type: "no_recent_uploads",
          severity: "warning",
          artisanId: artisan._id,
          artisanName,
          artisanEmail,
          artisanImage,
          message: `${artisanName} n'a pas uploadé de produits depuis 60 jours`,
          lastUploadDate: lastProduct.createdAt,
        });
      }

      // Alert 2: Many pending products (more than 5)
      const pendingCount = await Product.countDocuments({
        artisan: artisanUserId,
        isApproved: false,
      });
      if (pendingCount > 5) {
        alerts.push({
          type: "many_pending_products",
          severity: "warning",
          artisanId: artisan._id,
          artisanName,
          artisanEmail,
          artisanImage,
          message: `${artisanName} a ${pendingCount} produits en attente d'approbation`,
          pendingCount,
        });
      }

      // Alert 3: High views without sales
      const artisanProducts = await Product.find({ artisan: artisanUserId }).select("_id views").lean();
      const productIds = artisanProducts.map((p) => p._id);
      const totalViews = artisanProducts.reduce((sum, p) => sum + (p.views || 0), 0);

      const [salesData] = await Order.aggregate([
        {
          $match: {
            "items.product": { $in: productIds },
            status: "delivered",
          },
        },
        { $unwind: "$items" },
        { $match: { "items.product": { $in: productIds } } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
            orders: { $sum: 1 },
          },
        },
      ]);

      const totalRevenue = salesData?.totalRevenue || 0;
      const totalOrders = salesData?.orders || 0;

      if (totalViews > 100 && totalOrders === 0) {
        alerts.push({
          type: "high_views_no_sales",
          severity: "info",
          artisanId: artisan._id,
          artisanName,
          artisanEmail,
          artisanImage,
          message: `${artisanName} a ${totalViews} vues mais aucune vente`,
          totalViews,
          totalOrders,
        });
      }

      // Alert 4: Zero sales (has products but no delivered orders)
      const hasProducts = await Product.countDocuments({ artisan: artisanUserId }) > 0;
      if (hasProducts && totalOrders === 0) {
        alerts.push({
          type: "zero_sales",
          severity: "warning",
          artisanId: artisan._id,
          artisanName,
          artisanEmail,
          artisanImage,
          message: `${artisanName} a des produits mais aucune vente`,
          productCount: await Product.countDocuments({ artisan: artisanUserId }),
        });
      }

      // Alert 5: Products with no views
      const productsWithNoViews = await Product.countDocuments({
        artisan: artisanUserId,
        views: 0,
      });
      if (productsWithNoViews > 3) {
        alerts.push({
          type: "products_no_views",
          severity: "info",
          artisanId: artisan._id,
          artisanName,
          artisanEmail,
          artisanImage,
          message: `${artisanName} a ${productsWithNoViews} produits sans vues`,
          productsWithNoViews,
        });
      }

      // Alert 6: Unusual drop in monthly sales (more than 50% drop)
      const { currentStart, currentEnd, prevStart, prevEnd } = getMonthRanges();
      const [currentMonthSales] = await Order.aggregate([
        {
          $match: {
            "items.product": { $in: productIds },
            status: "delivered",
            createdAt: { $gte: currentStart, $lt: currentEnd },
          },
        },
        { $unwind: "$items" },
        { $match: { "items.product": { $in: productIds } } },
        {
          $group: {
            _id: null,
            total: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
          },
        },
      ]);

      const [prevMonthSales] = await Order.aggregate([
        {
          $match: {
            "items.product": { $in: productIds },
            status: "delivered",
            createdAt: { $gte: prevStart, $lt: prevEnd },
          },
        },
        { $unwind: "$items" },
        { $match: { "items.product": { $in: productIds } } },
        {
          $group: {
            _id: null,
            total: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
          },
        },
      ]);

      const currentTotal = currentMonthSales?.total || 0;
      const prevTotal = prevMonthSales?.total || 0;

      if (prevTotal > 0 && currentTotal < prevTotal * 0.5) {
        const dropPercent = ((prevTotal - currentTotal) / prevTotal) * 100;
        alerts.push({
          type: "sales_drop",
          severity: "critical",
          artisanId: artisan._id,
          artisanName,
          artisanEmail,
          artisanImage,
          message: `${artisanName} a une baisse de ${dropPercent.toFixed(1)}% des ventes ce mois`,
          prevMonthRevenue: prevTotal,
          currentMonthRevenue: currentTotal,
          dropPercent,
        });
      }
    }

    // Sort alerts by severity (critical > warning > info)
    const severityOrder = { critical: 0, warning: 1, info: 2 };
    alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

    res.json({
      alerts,
      total: alerts.length,
      critical: alerts.filter((a) => a.severity === "critical").length,
      warning: alerts.filter((a) => a.severity === "warning").length,
      info: alerts.filter((a) => a.severity === "info").length,
    });
  } catch (error) {
    console.error("[getArtisanAlerts]", error);
    res.status(500).json({ message: error.message });
  }
};
