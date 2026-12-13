import express from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';

const router = express.Router();

// JSON parser with 10KB limit.
// Runs AFTER authentication: the auth middleware only inspects headers,
// so it does not need a parsed body. Keeping the parser after auth means
// unauthenticated requests are rejected (403) before any body parsing,
// while the 10kb limit still produces a 413 via the app error handler.
const cspJsonParser = express.json({
  limit: '10kb',
  type: ['application/json', 'application/csp-report', 'application/reports+json'],
  strict: false
});

// Authentication middleware for CSP reporting endpoint
// Verifies the shared secret from Next.js/Vercel to prevent direct access and IP spoofing
const cspAuthMiddleware = (req, res, next) => {
  const internalKey = req.headers['x-internal-key'];
  const expectedKey = process.env.INTERNAL_API_KEY;
  const isDev = process.env.NODE_ENV !== 'production';

  // In production, INTERNAL_API_KEY is required
  if (!isDev && !expectedKey) {
    console.error('CSP authentication: INTERNAL_API_KEY not configured in production');
    return res.status(500).json({ message: 'Server configuration error' });
  }

  // In development, allow requests without key if from localhost
  if (isDev) {
    const isLocalhost = req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1';
    if (isLocalhost && !internalKey) {
      return next();
    }
  }

  // Verify the secret using constant-time comparison to prevent timing attacks
  if (!internalKey || !expectedKey) {
    return res.status(403).json({ message: 'Unauthorized' });
  }

  // Safe constant-time comparison
  const keyBuffer = Buffer.from(internalKey, 'utf8');
  const expectedBuffer = Buffer.from(expectedKey, 'utf8');
  
  if (keyBuffer.length !== expectedBuffer.length) {
    return res.status(403).json({ message: 'Unauthorized' });
  }

  const match = crypto.timingSafeEqual(keyBuffer, expectedBuffer);
  if (!match) {
    return res.status(403).json({ message: 'Unauthorized' });
  }

  next();
};

// Rate limit CSP reports to prevent abuse (100 per minute per IP)
const cspReportLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 reports per minute per IP
  message: { success: false, message: 'Too many CSP reports' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

// POST /api/csp-report/report — CSP violation reporting endpoint
// Browsers send CSP reports with Content-Type: application/csp-report
// Middleware order: authentication (headers only) → JSON parser (10KB limit) → rate limiter → handler
router.post('/report', cspAuthMiddleware, cspJsonParser, cspReportLimiter, (req, res) => {
  try {
    // CSP reports can be wrapped in 'csp-report' object or sent directly
    // Handle both formats for compatibility
    const body = req.body;
    const report = body && body['csp-report'] ? body['csp-report'] : body;
    
    // Validate report format
    if (!report || typeof report !== 'object') {
      return res.status(400).json({ message: 'Invalid CSP report format' });
    }
    
    const reportSize = JSON.stringify(report).length;
    if (reportSize > 10000) {
      console.warn('CSP report too large:', reportSize, 'bytes');
      return res.status(413).json({ message: 'CSP report too large' });
    }
    
    // Sanitize URLs for logging: strip query strings and fragments,
    // drop credentials, and cap the logged length. Used for
    // document-uri, blocked-uri, source-file, and any other URI field.
    const sanitizeUrl = (url, maxLength = 200) => {
      if (!url || typeof url !== 'string') return 'N/A';
      let clean;
      try {
        const parsed = new URL(url);
        // Rebuild from components so userinfo, query, and fragment are dropped
        clean = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
      } catch {
        // Not a parseable URL (e.g. 'inline', 'eval', relative path):
        // still strip anything that looks like a query string or fragment
        clean = url.split(/[?#]/)[0];
      }
      return clean.length > maxLength ? clean.substring(0, maxLength) + '...' : clean;
    };
    
    // Limit string field lengths for logging
    const truncate = (str, maxLength = 100) => {
      if (!str || typeof str !== 'string') return 'N/A';
      return str.length > maxLength ? str.substring(0, maxLength) + '...' : str;
    };
    
    // Log CSP violations for analysis (sanitized, no secrets logged)
    console.log('🔒 CSP Violation Report:');
    console.log('Document URI:', sanitizeUrl(report['document-uri']));
    console.log('Violated Directive:', truncate(report['violated-directive'], 50));
    console.log('Blocked URI:', sanitizeUrl(report['blocked-uri']));
    console.log('Original Policy:', report['original-policy'] ? '(truncated)' : 'N/A');
    console.log('Disposition:', truncate(report.disposition, 30));
    console.log('Source File:', sanitizeUrl(report['source-file']));
    console.log('Line Number:', report['line-number'] || 'N/A');
    console.log('Column Number:', report['column-number'] || 'N/A');
    console.log('Report Size:', reportSize, 'bytes');
    console.log('---');
    
    // In production, you might want to store these in a database
    // or send them to a monitoring service like Sentry
    
    res.status(204).send(); // No Content - CSP spec requires 204
  } catch (error) {
    console.error('Error processing CSP report:', error);
    res.status(400).json({ message: 'Invalid CSP report' });
  }
});

export default router;
