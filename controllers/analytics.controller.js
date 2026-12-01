import Analytics from '../models/Analytics.js';

// Simple in-memory rate limiter (for production, use Redis-based solution)
const rateLimiter = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 100; // max 100 requests per minute per IP

function checkRateLimit(ip) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW;
  
  if (!rateLimiter.has(ip)) {
    rateLimiter.set(ip, []);
  }
  
  const requests = rateLimiter.get(ip);
  // Remove old requests outside the window
  const validRequests = requests.filter((timestamp) => timestamp > windowStart);
  
  if (validRequests.length >= RATE_LIMIT_MAX) {
    return false;
  }
  
  validRequests.push(now);
  rateLimiter.set(ip, validRequests);
  return true;
}

// Simple bot detection based on user agent
function isBot(userAgent) {
  if (!userAgent) return true;
  const botPatterns = [
    /bot/i, /crawler/i, /spider/i, /scraper/i,
    /curl/i, /wget/i, /python/i, /java/i,
    /headless/i, /phantom/i, /selenium/i,
  ];
  return botPatterns.some((pattern) => pattern.test(userAgent));
}

// Detect device category from user agent
function getDeviceCategory(userAgent) {
  if (!userAgent) return 'unknown';
  
  const ua = userAgent.toLowerCase();
  if (/mobile|android|iphone|ipod|blackberry|iemobile|opera mini/i.test(ua)) {
    return 'mobile';
  }
  if (/tablet|ipad|playbook|kindle/i.test(ua)) {
    return 'tablet';
  }
  if (/desktop|windows|macintosh|linux|x11/i.test(ua)) {
    return 'desktop';
  }
  return 'unknown';
}

// ─────────────────────────────────────────
// @desc    Track page view
// @route   POST /api/analytics/track
// @access  Public
// ─────────────────────────────────────────
export const trackPageView = async (req, res) => {
  try {
    const { visitorId, sessionId, path, deviceCategory, referrer } = req.body;
    const ip = req.ip || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'];

    // Basic validation
    if (!visitorId || !sessionId || !path) {
      return res.status(400).json({ message: 'visitorId, sessionId, and path are required' });
    }

    // Rate limiting
    if (!checkRateLimit(ip)) {
      return res.status(429).json({ message: 'Too many requests' });
    }

    // Bot filtering
    if (isBot(userAgent)) {
      return res.status(200).json({ message: 'Bot ignored' });
    }

    // Exclude admin paths
    if (path.startsWith('/dashboard') || path.startsWith('/admin')) {
      return res.status(200).json({ message: 'Admin page excluded' });
    }

    // Create analytics record
    const analytics = await Analytics.create({
      visitorId,
      sessionId,
      path,
      deviceCategory: deviceCategory || getDeviceCategory(userAgent),
      referrer: referrer || req.headers.referer || '',
      timestamp: new Date(),
    });

    res.status(201).json({ success: true, id: analytics._id });
  } catch (error) {
    console.error('Analytics tracking error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Helper function to calculate date range based on period
function getDateRange(period) {
  const now = new Date();
  const startDate = new Date();

  switch (period) {
    case '24h':
      startDate.setHours(now.getHours() - 24);
      break;
    case '7d':
      startDate.setDate(now.getDate() - 7);
      break;
    case '30d':
      startDate.setDate(now.getDate() - 30);
      break;
    case '12m':
      startDate.setMonth(now.getMonth() - 12);
      break;
    default:
      startDate.setDate(now.getDate() - 7); // default to 7 days
  }

  return { startDate, endDate: now };
}

// ─────────────────────────────────────────
// @desc    Get analytics stats for a period
// @route   GET /api/analytics/stats
// @access  Admin
// ─────────────────────────────────────────
export const getAnalyticsStats = async (req, res) => {
  try {
    const { period = '7d' } = req.query;
    const { startDate, endDate } = getDateRange(period);

    // Aggregation pipeline for stats
    const stats = await Analytics.aggregate([
      {
        $match: {
          timestamp: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $facet: {
          uniqueVisitors: [
            {
              $group: {
                _id: '$visitorId',
              },
            },
            {
              $count: 'count',
            },
          ],
          totalVisits: [
            {
              $group: {
                _id: '$sessionId',
              },
            },
            {
              $count: 'count',
            },
          ],
          pageViews: [
            {
              $count: 'count',
            },
          ],
          // Time series data for charts
          timeSeries: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: period === '24h' ? '%Y-%m-%d %H:00' : '%Y-%m-%d',
                    date: '$timestamp',
                  },
                },
                visitors: { $addToSet: '$visitorId' },
                sessions: { $addToSet: '$sessionId' },
                views: { $sum: 1 },
              },
            },
            {
              $project: {
                date: '$_id',
                uniqueVisitors: { $size: '$visitors' },
                totalVisits: { $size: '$sessions' },
                pageViews: '$views',
              },
            },
            {
              $sort: { date: 1 },
            },
          ],
        },
      },
    ]);

    const result = stats[0] || {};
    const uniqueVisitors = result.uniqueVisitors?.[0]?.count || 0;
    const totalVisits = result.totalVisits?.[0]?.count || 0;
    const pageViews = result.pageViews?.[0]?.count || 0;
    const timeSeries = result.timeSeries || [];

    res.json({
      period,
      uniqueVisitors,
      totalVisits,
      pageViews,
      timeSeries,
      startDate,
      endDate,
    });
  } catch (error) {
    console.error('Analytics stats error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ─────────────────────────────────────────
// @desc    Get most visited pages
// @route   GET /api/analytics/pages
// @access  Admin
// ─────────────────────────────────────────
export const getTopPages = async (req, res) => {
  try {
    const { period = '7d', limit = 20 } = req.query;
    const { startDate, endDate } = getDateRange(period);

    const topPages = await Analytics.aggregate([
      {
        $match: {
          timestamp: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$path',
          views: { $sum: 1 },
          uniqueVisitors: { $addToSet: '$visitorId' },
        },
      },
      {
        $project: {
          path: '$_id',
          views: 1,
          uniqueVisitors: { $size: '$uniqueVisitors' },
        },
      },
      {
        $sort: { views: -1 },
      },
      {
        $limit: parseInt(limit) || 20,
      },
    ]);

    res.json({
      period,
      pages: topPages,
    });
  } catch (error) {
    console.error('Analytics pages error:', error);
    res.status(500).json({ message: error.message });
  }
};
