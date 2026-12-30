import { getTenantModels } from '../utils/tenantModels.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function listEmployees(req, res, next) {
  try {
    const { User, Role } = await getTenantModels(req.tenant);
    const users = await User.find({ tenantId: req.tenant.tenantId }).select('-password').sort({ createdAt: -1 }).lean();
    const roles = await Role.find({ tenantId: req.tenant.tenantId }).lean();
    const roleMap = new Map(roles.map((r) => [String(r._id), r.name]));
    const employees = users.map((u) => ({
      id: String(u._id), name: u.name, email: u.email, role: roleMap.get(String(u.roleId)) || 'Unassigned',
      isActive: u.isActive, department: u.department || '', designation: u.designation || '',
      employmentType: u.employmentType || 'employee', joiningDate: u.joiningDate || u.createdAt,
      mentor: u.mentor || '', createdAt: u.createdAt,
    }));
    return sendSuccess(res, 200, { employees, total: employees.length, active: employees.filter((u) => u.isActive).length, interns: employees.filter((u) => u.employmentType === 'intern').length });
  } catch (error) { return next(error); }
}
