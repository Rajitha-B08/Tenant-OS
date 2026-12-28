import { getTenantModels } from '../utils/tenantModels.js';
import { sendError, sendSuccess } from '../utils/apiResponse.js';

const dateKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const today = () => dateKey();

export async function listAttendance(req, res, next) {
  try {
    const { Attendance, User } = await getTenantModels(req.tenant);
    const filter = { tenantId: req.tenant.tenantId };
    if (req.query.date) filter.dateKey = String(req.query.date);
    if (req.user.permissions.includes('attendance:read')) {
      if (req.query.userId) filter.userId = String(req.query.userId);
    } else {
      filter.userId = req.user.id; // employees can only see their own attendance
    }
    const rows = await Attendance.find(filter).sort({ dateKey: -1, checkIn: -1 }).lean();
    const ids = [...new Set(rows.map((r) => String(r.userId)))];
    const users = await User.find({ _id: { $in: ids }, tenantId: req.tenant.tenantId }).select('name email employmentType').lean();
    const map = new Map(users.map((u) => [String(u._id), u]));
    return sendSuccess(res, 200, { records: rows.map((r) => ({ ...r, id: String(r._id), employee: map.get(String(r.userId)) || null })) });
  } catch (error) { return next(error); }
}

export async function checkIn(req, res, next) {
  try {
    const { Attendance } = await getTenantModels(req.tenant);
    const key = today();
    let record = await Attendance.findOne({ tenantId: req.tenant.tenantId, userId: req.user.id, dateKey: key });
    if (record?.checkIn) return sendError(res, 409, 'ALREADY_CHECKED_IN', 'You have already checked in today');
    if (!record) record = new Attendance({ tenantId: req.tenant.tenantId, userId: req.user.id, dateKey: key });
    record.checkIn = new Date(); record.status = 'present'; record.source = 'self'; record.updatedBy = req.user.id;
    await record.save();
    return sendSuccess(res, 200, { record });
  } catch (error) { return next(error); }
}

export async function checkOut(req, res, next) {
  try {
    const { Attendance } = await getTenantModels(req.tenant);
    const record = await Attendance.findOne({ tenantId: req.tenant.tenantId, userId: req.user.id, dateKey: today() });
    if (!record?.checkIn) return sendError(res, 409, 'CHECK_IN_REQUIRED', 'Check in before checking out');
    if (record.checkOut) return sendError(res, 409, 'ALREADY_CHECKED_OUT', 'You have already checked out today');
    record.checkOut = new Date(); record.source = 'self'; record.updatedBy = req.user.id; await record.save();
    return sendSuccess(res, 200, { record });
  } catch (error) { return next(error); }
}

export async function adminUpsertAttendance(req, res, next) {
  try {
    const { Attendance, User } = await getTenantModels(req.tenant);
    const { userId, date, status, note, checkIn, checkOut } = req.body || {};
    if (!userId || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !['present', 'absent', 'leave'].includes(status)) return sendError(res, 400, 'INVALID_ATTENDANCE', 'Provide userId, date (YYYY-MM-DD), and a valid status');
    const exists = await User.exists({ _id: userId, tenantId: req.tenant.tenantId });
    if (!exists) return sendError(res, 404, 'EMPLOYEE_NOT_FOUND', 'Employee not found in this company');
    const values = { status, note: typeof note === 'string' ? note.slice(0, 300) : '', source: 'admin', updatedBy: req.user.id, checkIn: checkIn ? new Date(checkIn) : null, checkOut: checkOut ? new Date(checkOut) : null };
    const record = await Attendance.findOneAndUpdate({ tenantId: req.tenant.tenantId, userId, dateKey: date }, { $set: values, $setOnInsert: { tenantId: req.tenant.tenantId, userId, dateKey: date } }, { new: true, upsert: true, runValidators: true });
    return sendSuccess(res, 200, { record });
  } catch (error) { return next(error); }
}
