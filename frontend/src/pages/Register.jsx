import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/auth/AuthLayout';
import FormField from '../components/auth/FormField';
import useAuth from '../hooks/useAuth';
import useAuthForm from '../hooks/useAuthForm';
import { registerValidators, PASSWORD_MIN_LENGTH } from '../utils/authValidation';
import { toFormError } from '../utils/authErrors';
import { DEFAULT_REDIRECT } from '../utils/authConfig';

export default function Register() {
  const { status, register } = useAuth();
  const navigate = useNavigate();

  const form = useAuthForm({
    initialValues: { name: '', email: '', password: '', confirmPassword: '' },
    validators: registerValidators,
    onSubmit: async ({ name, email, password }) => {
      // confirmPassword is a UI-only check and is never sent.
      try {
        await register({ name, email, password });
      } catch (err) {
        throw toFormError(err);
      }
      navigate('/login', { replace: true, state: { registered: true } });
    },
  });

  if (status === 'authenticated') return <Navigate to={DEFAULT_REDIRECT} replace />;

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Join your company's workspace on TenantOS."
      footer={
        <>
          Already have an account? <Link to="/login">Log in</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={form.handleSubmit} noValidate>
        {form.submitError && (
          <p className="auth-alert" role="alert">
            {form.submitError}
          </p>
        )}

        <FormField
          label="Full name"
          name="name"
          autoComplete="name"
          value={form.values.name}
          onChange={form.handleChange}
          onBlur={form.handleBlur}
          error={form.errors.name}
          disabled={form.isSubmitting}
        />

        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.values.email}
          onChange={form.handleChange}
          onBlur={form.handleBlur}
          error={form.errors.email}
          disabled={form.isSubmitting}
        />

        <FormField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={`Use at least ${PASSWORD_MIN_LENGTH} characters.`}
          value={form.values.password}
          onChange={form.handleChange}
          onBlur={form.handleBlur}
          error={form.errors.password}
          disabled={form.isSubmitting}
        />

        <FormField
          label="Confirm password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          value={form.values.confirmPassword}
          onChange={form.handleChange}
          onBlur={form.handleBlur}
          error={form.errors.confirmPassword}
          disabled={form.isSubmitting}
        />

        <button type="submit" className="auth-submit" disabled={form.isSubmitting}>
          {form.isSubmitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
}