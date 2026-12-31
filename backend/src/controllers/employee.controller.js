import { getTenantModels } from '../utils/tenantModels.js';
import { sendError, sendSuccess } from '../utils/apiResponse.js';

export async function listEmployees(req, res, next) {
  try {
    const tenant = req.tenant;

    if (!tenant?.tenantId) {
      throw new Error('Tenant context is missing');
    }

    const { User, Role, Invitation } =
      await getTenantModels(tenant);

    const now = new Date();

    const [users, roles, invitations] = await Promise.all([
      User.find({ tenantId: tenant.tenantId })
        .select('-password')
        .sort({ createdAt: -1 })
        .lean(),

      Role.find({ tenantId: tenant.tenantId })
        .select('_id name')
        .lean(),

      Invitation.find({
        tenantId: tenant.tenantId,
        status: 'pending',
        expiresAt: { $gt: now },
      })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const roleMap = new Map(
      roles.map((role) => [
        String(role._id),
        role.name,
      ])
    );

    const activeEmployees = users.map((user) => ({
      id: String(user._id),
      name: user.name,
      email: user.email,

      role:
        roleMap.get(String(user.roleId)) ||
        'Unassigned',

      status: user.isActive
        ? 'active'
        : 'suspended',

      isActive: Boolean(user.isActive),

      department: user.department || '',
      designation: user.designation || '',

      employmentType:
        user.employmentType || 'employee',

      joiningDate:
        user.joiningDate || user.createdAt,

      mentor: user.mentor || '',
      createdAt: user.createdAt,
    }));

    const pendingEmployees = invitations.map(
      (invitation) => ({
        id: `invitation-${invitation._id}`,

        name: invitation.email,
        email: invitation.email,

        role:
          roleMap.get(String(invitation.roleId)) ||
          'Unassigned',

        status: 'invited',
        isActive: false,

        department: '',
        designation: '',
        employmentType: 'employee',

        joiningDate: null,
        mentor: '',

        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt,
      })
    );

    const employees = [
      ...activeEmployees,
      ...pendingEmployees,
    ];

    return sendSuccess(res, 200, {
      employees,
      total: employees.length,

      active: activeEmployees.filter(
        (employee) => employee.status === 'active'
      ).length,

      suspended: activeEmployees.filter(
        (employee) => employee.status === 'suspended'
      ).length,

      invited: pendingEmployees.length,

      interns: activeEmployees.filter(
        (employee) =>
          employee.employmentType === 'intern'
      ).length,
    });
  } catch (error) {
    return next(error);
  }
}