import { getTenantModels } from '../utils/tenantModels.js';
import { sendError, sendSuccess } from '../utils/apiResponse.js';

export async function listProgress(req, res, next) {
  try { const { ProgressItem } = await getTenantModels(req.tenant); const filter = { tenantId: req.tenant.tenantId }; if (!req.user.permissions.includes('progress:manage')) filter.userId = req.user.id; else if (req.query.userId) filter.userId = req.query.userId; const items = await ProgressItem.find(filter).sort({ dueDate: 1, createdAt: -1 }).lean(); return sendSuccess(res, 200, { items: items.map(i => ({ ...i, id: String(i._id) })) }); } catch (e) { return next(e); }
}
export async function createProgress(req, res, next) {
  try { const { ProgressItem, User } = await getTenantModels(req.tenant); const { userId, title, description = '', dueDate = null } = req.body || {}; if (!userId || typeof title !== 'string' || title.trim().length < 2) return sendError(res, 400, 'INVALID_PROGRESS_ITEM', 'Choose an employee and provide a title of at least 2 characters'); const employee = await User.exists({ _id: userId, tenantId: req.tenant.tenantId }); if (!employee) return sendError(res, 404, 'EMPLOYEE_NOT_FOUND', 'Employee not found in this company'); const item = await ProgressItem.create({ tenantId: req.tenant.tenantId, userId, title: title.trim(), description, dueDate: dueDate || null, createdBy: req.user.id }); return sendSuccess(res, 201, { item }); } catch (e) { return next(e); }
}
export async function updateProgress(req, res, next) {
  try { const { ProgressItem } = await getTenantModels(req.tenant); const allowed = {}; for (const key of ['status', 'percentComplete', 'mentorFeedback', 'title', 'description', 'dueDate']) if (req.body?.[key] !== undefined) allowed[key] = req.body[key]; if (allowed.status === 'completed') allowed.percentComplete = 100; if (allowed.percentComplete === 100) allowed.status = 'completed'; const item = await ProgressItem.findOneAndUpdate({ _id: req.params.id, tenantId: req.tenant.tenantId }, { $set: allowed }, { new: true, runValidators: true }); if (!item) return sendError(res, 404, 'PROGRESS_ITEM_NOT_FOUND', 'Progress item not found'); return sendSuccess(res, 200, { item }); } catch (e) { return next(e); }
}
