import express from 'express';

const router = express.Router();

// POST /api/csp-report — CSP violation reporting endpoint
router.post('/report', (req, res) => {
  try {
    const report = req.body;
    
    // Log CSP violations for analysis
    console.log('🔒 CSP Violation Report:');
    console.log('Document URI:', report['document-uri']);
    console.log('Violated Directive:', report['violated-directive']);
    console.log('Blocked URI:', report['blocked-uri']);
    console.log('Original Policy:', report['original-policy']);
    console.log('Disposition:', report.disposition);
    console.log('Source File:', report['source-file']);
    console.log('Line Number:', report['line-number']);
    console.log('Column Number:', report['column-number']);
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
