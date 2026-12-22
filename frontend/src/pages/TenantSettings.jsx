import { useEffect, useState } from 'react';
import useAuth from '../hooks/useAuth';
import { useHasPermission } from '../hooks/usePermission';
import { settingsService } from '../services/settingsService';
import TenantSettingsForm from '../components/settings/TenantSettingsForm';
import '../components/auth/auth.css';
import '../components/settings/settings.css';

export default function TenantSettings({ onSaved }) {
  const { token } = useAuth();
  const canEdit = useHasPermission('settings:update');

  const [state, setState] = useState({ status: 'loading', settings: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    settingsService
      .get(token)
      .then((settings) => {
        if (!cancelled) setState({ status: 'ready', settings, error: '' });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', settings: null, error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  const retry = () => {
    setState({ status: 'loading', settings: null, error: '' });
    setReloadKey((key) => key + 1);
  };

  const handleSave = async (values) => {
    const saved = await settingsService.update(token, values);
    setState({ status: 'ready', settings: saved, error: '' });
    // Let the rest of the app (e.g. the tenant branding context) pick up the change.
    if (onSaved) onSaved(saved);
    return saved;
  };

  return (
    <section className="settings-page">
      <h1 className="settings-title">Company settings</h1>
      <p className="settings-subtitle">Your company name, logo and brand colour.</p>

      {state.status === 'loading' && (
        <p className="settings-status" role="status">
          Loading settings...
        </p>
      )}

      {state.status === 'error' && (
        <div className="settings-status" role="alert">
          <p>{state.error}</p>
          <button type="button" className="settings-retry" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'ready' && (
        <TenantSettingsForm
          initialValues={{
            name: state.settings.name,
            logoUrl: state.settings.logoUrl,
            primaryColor: state.settings.primaryColor,
          }}
          canEdit={canEdit}
          onSave={handleSave}
        />
      )}
    </section>
  );
}