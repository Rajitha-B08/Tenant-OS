import { useState } from 'react';
import FormField from '../auth/FormField';
import useAuthForm from '../../hooks/useAuthForm';
import { settingsValidators, isValidHexColor } from '../../utils/settingsValidation';
import { toFormError } from '../../utils/authErrors';
import './settings.css';

const FALLBACK_COLOR = '#566270';

// Re-mounted (via key) whenever the URL changes, so a bad URL doesn't hide a later good one.
function LogoPreview({ url, name }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return <div className="settings-logo settings-logo--empty" aria-hidden="true">{(name || '?').charAt(0).toUpperCase()}</div>;
  }
  return <img className="settings-logo" src={url} alt="" onError={() => setFailed(true)} />;
}

export default function TenantSettingsForm({ initialValues, canEdit, onSave }) {
  const [saved, setSaved] = useState(false);

  const form = useAuthForm({
    initialValues,
    validators: settingsValidators,
    onSubmit: async (values) => {
      try {
        await onSave(values);
        setSaved(true);
      } catch (err) {
        throw toFormError(err);
      }
    },
  });

  const handleChange = (event) => {
    setSaved(false);
    form.handleChange(event);
  };

  const logoUrl = form.values.logoUrl.trim();
  const previewColor = isValidHexColor(form.values.primaryColor) ? form.values.primaryColor.trim() : FALLBACK_COLOR;
  const disabled = !canEdit || form.isSubmitting;

  return (
    <div className="settings-layout form-scope">
      <form className="auth-form" onSubmit={form.handleSubmit} noValidate>
        {!canEdit && (
          <p className="auth-notice" role="status">
            You can view these settings but not change them.
          </p>
        )}
        {saved && (
          <p className="auth-notice" role="status">
            Settings saved.
          </p>
        )}
        {form.submitError && (
          <p className="auth-alert" role="alert">
            {form.submitError}
          </p>
        )}

        <FormField
          label="Company name"
          name="name"
          autoComplete="organization"
          value={form.values.name}
          onChange={handleChange}
          onBlur={form.handleBlur}
          error={form.errors.name}
          hint="Company name is managed by your TenantOS administrator."
          disabled
        />

        <FormField
          label="Logo address"
          name="logoUrl"
          type="url"
          hint="Optional. A link to your logo image, starting with https://"
          value={form.values.logoUrl}
          onChange={handleChange}
          onBlur={form.handleBlur}
          error={form.errors.logoUrl}
          disabled={disabled}
        />

        <FormField
          label="Brand colour"
          name="primaryColor"
          hint="A hex colour, like #1F5F8B"
          value={form.values.primaryColor}
          onChange={handleChange}
          onBlur={form.handleBlur}
          error={form.errors.primaryColor}
          disabled={disabled}
        />

        {canEdit && (
          <button type="submit" className="auth-submit" disabled={form.isSubmitting}>
            {form.isSubmitting ? 'Saving...' : 'Save settings'}
          </button>
        )}
      </form>

      <aside className="settings-preview" aria-label="Preview">
        <p className="settings-preview__label">Preview</p>
        <div className="settings-preview__card">
          <LogoPreview key={logoUrl} url={logoUrl} name={form.values.name.trim()} />
          <p className="settings-preview__name">{form.values.name.trim() || 'Your company'}</p>
          <span className="settings-preview__button" style={{ background: previewColor }}>
            Sample button
          </span>
        </div>
      </aside>
    </div>
  );
}