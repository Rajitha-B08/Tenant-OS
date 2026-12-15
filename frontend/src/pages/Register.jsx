import { Link } from 'react-router-dom';
import AuthLayout from '../components/auth/AuthLayout';
import FormField from '../components/auth/FormField';
import useAuthForm from '../hooks/useAuthForm';
import { registerValidators, PASSWORD_MIN_LENGTH } from '../utils/authValidation';

export default function Register() {
  const form = useAuthForm({
    initialValues: { name: '', email: '', password: '', confirmPassword: '' },
    validators: registerValidators,
    onSubmit: async () => {
      // Day 7: const { name, email, password } = values;  // never send confirmPassword
      //        await authService.register({ name, email, password });
      console.info('Registration form is valid. API connection comes on Day 7.');
    },
  });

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