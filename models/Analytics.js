import mongoose from 'mongoose';

const analyticsSchema = new mongoose.Schema(
  {
    visitorId: {
      type: String,
      required: true,
      index: true,
    },
    sessionId: {
      type: String,
      required: true,
      index: true,
    },
    path: {
      type: String,
      required: true,
      index: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    deviceCategory: {
      type: String,
      enum: ['desktop', 'mobile', 'tablet', 'unknown'],
      default: 'unknown',
    },
    referrer: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for common queries
analyticsSchema.index({ timestamp: -1 });
analyticsSchema.index({ timestamp: -1, visitorId: 1 });
analyticsSchema.index({ timestamp: -1, sessionId: 1 });
analyticsSchema.index({ path: 1, timestamp: -1 });

// TTL index for automatic data retention (12 months)
analyticsSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

export default mongoose.model('Analytics', analyticsSchema);
