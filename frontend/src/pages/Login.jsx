import { Link } from 'react-router-dom';
import AuthLayout from '../components/auth/AuthLayout';
import FormField from '../components/auth/FormField';
import useAuthForm from '../hooks/useAuthForm';
import { loginValidators } from '../utils/authValidation';

export default function Login() {
  const form = useAuthForm({
    initialValues: { email: '', password: '' },
    validators: loginValidators,
    onSubmit: async () => {
      // Day 7: const { token, user } = await authService.login(values);
      console.info('Login form is valid. API connection comes on Day 7.');
    },
  });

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