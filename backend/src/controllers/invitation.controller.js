import { getTenantModels } from '../utils/tenantModels.js';
import {
  sendError,
  sendSuccess,
} from '../utils/apiResponse.js';

const EMAIL_REGEX =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

const INVITATION_EXPIRY_DAYS = 7;

export async function createInvitation(req, res, next) {
  try {
    const tenant = req.tenant;

    if (!tenant?.tenantId) {
      throw new Error('Tenant context is missing');
    }

    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';

    const roleId = req.body?.roleId;

    if (
      !email ||
      email.length > 254 ||
      !EMAIL_REGEX.test(email)
    ) {
      return sendError(
        res,
        400,
        'INVALID_EMAIL',
        'Enter a valid email address'
      );
    }

    if (
      typeof roleId !== 'string' ||
      !OBJECT_ID_REGEX.test(roleId)
    ) {
      return sendError(
        res,
        400,
        'INVALID_ROLE',
        'Select a valid role'
      );
    }

    const { User, Role, Invitation } =
      await getTenantModels(tenant);

    // Verify that the selected role belongs to this tenant.
    const role = await Role.findOne({
      _id: roleId,
      tenantId: tenant.tenantId,
    });

    if (!role) {
      return sendError(
        res,
        400,
        'INVALID_ROLE',
        'The selected role does not belong to this company'
      );
    }

    // Do not invite an email that already has an account.
    const existingUser = await User.exists({
      tenantId: tenant.tenantId,
      email,
    });

    if (existingUser) {
      return sendError(
        res,
        409,
        'EMAIL_ALREADY_EXISTS',
        'An employee with this email already exists'
      );
    }

    // Release expired invitations before checking for duplicates.
    await Invitation.updateMany(
    {
        tenantId: tenant.tenantId,
        email,
        status: 'pending',
        expiresAt: { $lte: new Date() },
    },
    {
        $set: { status: 'revoked' },
    }
    );

    const existingInvitation = await Invitation.findOne({
      tenantId: tenant.tenantId,
      email,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });

    if (existingInvitation) {
      return sendError(
        res,
        409,
        'INVITATION_ALREADY_PENDING',
        'An active invitation already exists for this email'
      );
    }

    const expiresAt = new Date(
      Date.now() +
      INVITATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000
    );

    const invitation = await Invitation.create({
      tenantId: tenant.tenantId,
      email,
      roleId: role._id,
      invitedBy: req.user.id,
      status: 'pending',
      expiresAt,
    });

    console.info('[audit] invitation created', {
      tenantId: tenant.tenantId,
      actorId: String(req.user.id),
      invitationId: String(invitation._id),
    });

    return sendSuccess(res, 201, {
      invitation: {
        id: String(invitation._id),
        email: invitation.email,
        role: role.name,
        status: 'invited',
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
      },

      delivery: {
        sent: false,
        message:
          'Invitation saved successfully. Email delivery is not configured yet.',
      },
    });
  } catch (error) {
    if (error?.code === 11000) {
      return sendError(
        res,
        409,
        'INVITATION_ALREADY_PENDING',
        'An active invitation already exists for this email'
      );
    }

    if (error?.name === 'ValidationError') {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Invalid invitation details'
      );
    }

    return next(error);
  }
}