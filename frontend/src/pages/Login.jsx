/**
 * Login.jsx
 * Day 7: connected to POST /api/auth/login through AuthProvider.
 * After a successful login the user is sent to the page they came from,
 * or to DEFAULT_REDIRECT.
 */
import { Link, Navigate, useLocation } from 'react-router-dom';
import AuthLayout from '../components/auth/AuthLayout';
import FormField from '../components/auth/FormField';
import useAuth from '../hooks/useAuth';
import useAuthForm from '../hooks/useAuthForm';
import { loginValidators } from '../utils/authValidation';
import { toFormError } from '../utils/authErrors';
import { DEFAULT_REDIRECT } from '../utils/authConfig';

export default function Login() {
  const { status, login } = useAuth();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || DEFAULT_REDIRECT;

  const form = useAuthForm({
    initialValues: { email: '', password: '' },
    validators: loginValidators,
    onSubmit: async (values) => {
      try {
        await login(values); // status becomes 'authenticated' and the redirect below kicks in
      } catch (err) {
        throw toFormError(err);
      }
    },
  });

  if (status === 'authenticated') return <Navigate to={redirectTo} replace />;

  return (
    <AuthLayout
      title="Log in"
      subtitle="Use the email and password for your company account."
      footer={
        <>
          New to TenantOS? <Link to="/register">Create an account</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={form.handleSubmit} noValidate>
        {location.state?.registered && !form.submitError && (
          <p className="auth-notice" role="status">
            Account created. Log in to continue.
          </p>
        )}
        {form.submitError && (
          <p className="auth-alert" role="alert">
            {form.submitError}
          </p>
        )}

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
          autoComplete="current-password"
          value={form.values.password}
          onChange={form.handleChange}
          onBlur={form.handleBlur}
          error={form.errors.password}
          disabled={form.isSubmitting}
        />

        <button type="submit" className="auth-submit" disabled={form.isSubmitting}>
          {form.isSubmitting ? 'Logging in...' : 'Log in'}
        </button>
      </form>
    </AuthLayout>
  );
}