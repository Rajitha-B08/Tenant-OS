import mongoose from 'mongoose';
export const progressItemSchema = new mongoose.Schema({
  tenantId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'User', index: true },
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  status: { type: String, enum: ['not-started', 'in-progress', 'completed'], default: 'not-started' },
  percentComplete: { type: Number, min: 0, max: 100, default: 0 },
  dueDate: { type: Date, default: null },
  mentorFeedback: { type: String, trim: true, maxlength: 1000, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
progressItemSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });
