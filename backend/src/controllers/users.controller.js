import { getTenantModels } from '../utils/tenantModels.js';
import { hashPassword } from '../utils/password.js';
import { sendError, sendSuccess } from '../utils/apiResponse.js';

function requireTenant(req) {
  if (!req.tenant?.tenantId) {
    throw new Error('User routes need req.tenant: mount resolveTenant before them');
  }
  return req.tenant;
}

export async function listUsers(req, res, next) {
  try {
    const tenant = requireTenant(req);
    const { User, Role } = await getTenantModels(tenant);
    const [users, roles] = await Promise.all([
      User.find({ tenantId: tenant.tenantId })
        .select('name email roleId isActive createdAt')
        .sort({ createdAt: -1 })
        .lean(),
      Role.find({ tenantId: tenant.tenantId }).select('_id name').lean(),
    ]);

    const roleNames = new Map(roles.map((role) => [String(role._id), role.name]));
    const employees = users.map((user) => ({
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: roleNames.get(String(user.roleId)) || 'Unknown',
      isActive: user.isActive,
      createdAt: user.createdAt,
    }));

    return sendSuccess(res, 200, { employees });
  } catch (err) {
    return next(err);
  }
}

export async function createUser(req, res, next) {
  try {
    const tenant = requireTenant(req);
    const { User, Role } = await getTenantModels(tenant);
    const { name, email, password, roleId } = req.body;

    const role = await Role.findOne({ _id: roleId, tenantId: tenant.tenantId });
    if (!role) {
      return sendError(res, 400, 'INVALID_ROLE', 'Select a valid role for this company');
    }

    const passwordHash = await hashPassword(password);
    const user = await User.create({
      name,
      email,
      password: passwordHash,
      tenantId: tenant.tenantId,
      roleId: role._id,
      isActive: true,
    });

    console.info('[audit] employee created', {
      tenantId: tenant.tenantId,
      actorId: String(req.user.id),
      employeeId: String(user._id),
      role: role.name,
    });

    return sendSuccess(res, 201, {
      employee: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: role.name,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    if (err?.code === 11000) {
      return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'An employee with this email already exists in this company');
    }
    if (err?.name === 'ValidationError') {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Employee details are invalid');
    }
    return next(err);
  }
}