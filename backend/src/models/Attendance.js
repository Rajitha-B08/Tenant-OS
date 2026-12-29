import mongoose from 'mongoose';

export const attendanceSchema = new mongoose.Schema({
  tenantId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'User', index: true },
  dateKey: { type: String, required: true }, // YYYY-MM-DD in tenant-local time
  checkIn: { type: Date, default: null },
  checkOut: { type: Date, default: null },
  status: { type: String, enum: ['present', 'absent', 'leave'], default: 'present' },
  note: { type: String, trim: true, maxlength: 300, default: '' },
  source: { type: String, enum: ['self', 'admin'], default: 'self' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

attendanceSchema.index({ tenantId: 1, userId: 1, dateKey: 1 }, { unique: true });
