import { useCallback, useEffect, useMemo, useState } from 'react';
import Button from '../components/ui/Button.jsx';
import Card from '../components/ui/Card.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Alert from '../components/ui/Alert.jsx';
import EmployeeList from '../components/employees/EmployeeList.jsx';
import EmployeeSummary from '../components/employees/EmployeeSummary.jsx';
import InviteEmployeeModal from '../components/employees/InviteEmployeeModal.jsx';
import useAuth from '../hooks/useAuth.js';
import { employeesService } from '../services/employeesService.js';
import { formatDateTime } from '../utils/formatDate.js';
import { normalizeEmployees } from '../utils/normalizeEmployees.js';

const initialForm = { name: '', email: '', password: '', roleId: '' };

// The most employees one request asks for
const PAGE_LIMIT = 100;

function Employees() {
  const { token, user } = useAuth();
  const canCreate = user?.role === 'Admin';

  const [employees, setEmployees] = useState([]);
  const [roles, setRoles] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [highlightEmail, setHighlightEmail] = useState('');

  // Loads employees and roles. It throws when the request fails, so the caller decides what to show.
  const loadEmployees = useCallback(async () => {
    const [employeeData, roleData] = await Promise.all([
      employeesService.list(token, { limit: PAGE_LIMIT }),
      employeesService.listRoles(token),
    ]);

    // The list API sends either "employees" or "users"
    const items = employeeData.employees ?? employeeData.users ?? [];
    const availableRoles = roleData.roles || [];

    setEmployees(items);
    setTotal(employeeData.pagination?.total ?? employeeData.total ?? items.length);
    setRoles(availableRoles);

    return availableRoles;
  }, [token]);

  // A success message hides itself after a few seconds, together with the row highlight
  useEffect(() => {
    if (!success) return undefined;

    const timer = setTimeout(() => {
      setSuccess('');
      setHighlightEmail('');
    }, 8000);

    return () => clearTimeout(timer);
  }, [success]);

  // Initial employee and role loading
  useEffect(() => {
    let active = true;

    async function fetchInitialData() {
      try {
        const availableRoles = await loadEmployees();

        if (!active) return;

        setForm((current) => ({
          ...current,
          roleId:
            current.roleId ||
            availableRoles.find((role) => role.name === 'Viewer')?.id ||
            availableRoles[0]?.id ||
            '',
        }));
      } catch (err) {
        if (active) {
          setLoadError(err.message || 'Unable to load employees.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchInitialData();

    return () => {
      active = false;
    };
  }, [loadEmployees]);

  async function handleRetry() {
    setLoadError('');
    setLoading(true);

    try {
      await loadEmployees();
    } catch (err) {
      setLoadError(err.message || 'Unable to load employees.');
    } finally {
      setLoading(false);
    }
  }

  // Refreshes the list after a change. A failed refresh must not look like a failed change.
  function refreshEmployees() {
    return loadEmployees().catch((err) => {
      setError(err.message || 'Unable to refresh employees.');
    });
  }

  const displayEmployees = useMemo(() => normalizeEmployees(employees, roles), [employees, roles]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  // Sends the invitation. If it fails, the form shows the error message from the server.
  async function handleInvite(details) {
    setError('');
    setSuccess('');

    const result = await employeesService.invite(
      details,
      token
    );

    const expires = formatDateTime(result.invitation.expiresAt);

    setSuccess(
      `Invitation created for ${result.invitation.email}.${
        expires ? ` It expires on ${expires}.` : ''
      }`
    );
    setHighlightEmail(result.invitation.email);

    await refreshEmployees();
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setSuccess('');
    setSaving(true);

    try {
      const result = await employeesService.create(form, token);

      setSuccess(`${result.employee.name} was added successfully.`);
      setHighlightEmail(result.employee.email);

      setForm({
        ...initialForm,
        roleId:
          roles.find((role) => role.name === 'Viewer')?.id ||
          roles[0]?.id ||
          '',
      });

      setShowForm(false);

      await refreshEmployees();
    } catch (err) {
      setError(err.message || 'Unable to create employee.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Employees"
        description="Create and manage the people in your workspace."
        action={
          canCreate ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="secondary" onClick={() => setInviteOpen(true)}>
                Invite employee
              </Button>
              <Button
                onClick={() => {
                  setShowForm((value) => !value);
                  setError('');
                }}
              >
                {showForm ? 'Cancel' : 'Add employee'}
              </Button>
            </div>
          ) : null
        }
      />

      {loadError && (
        <Alert tone="error">
          {loadError}{' '}
          <Button variant="secondary" onClick={handleRetry}>
            Try again
          </Button>
        </Alert>
      )}
      {error && (
        <Alert tone="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert
          tone="success"
          onClose={() => {
            setSuccess('');
            setHighlightEmail('');
          }}
        >
          {success}
        </Alert>
      )}

      {!loadError && <EmployeeSummary employees={displayEmployees} loading={loading} />}

      {showForm && canCreate && (
        <Card style={{ marginBottom: 20 }}>
          <h2 style={{ marginTop: 0 }}>Create employee</h2>

          <form
            onSubmit={handleSubmit}
            style={{
              display: 'grid',
              gap: 14,
              maxWidth: 520,
            }}
          >
            <label style={{ display: 'grid', gap: 6 }}>
              <span>Full name</span>
              <input
                name="name"
                value={form.name}
                onChange={updateField}
                minLength={2}
                maxLength={100}
                required
                autoComplete="name"
                style={inputStyle}
              />
            </label>

            <label style={{ display: 'grid', gap: 6 }}>
              <span>Email address</span>
              <input
                name="email"
                type="email"
                value={form.email}
                onChange={updateField}
                maxLength={254}
                required
                autoComplete="email"
                style={inputStyle}
              />
            </label>

            <label style={{ display: 'grid', gap: 6 }}>
              <span>Initial password</span>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={updateField}
                  minLength={8}
                  maxLength={72}
                  required
                  autoComplete="new-password"
                  style={{ ...inputStyle, flex: 1 }}
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((previous) => !previous)}
                  style={{
                    padding: '8px 14px',
                    border: '1px solid #d1d5db',
                    borderRadius: 6,
                    cursor: 'pointer',
                    background: '#f9fafb',
                  }}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>

              <small>
                Use at least 8 characters. The password is securely hashed
                before storage.
              </small>
            </label>

            <label style={{ display: 'grid', gap: 6 }}>
              <span>Role</span>
              <select
                name="roleId"
                value={form.roleId}
                onChange={updateField}
                required
                style={inputStyle}
              >
                <option value="" disabled>
                  Select a role
                </option>

                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <Button
                type="submit"
                disabled={saving || !roles.length}
              >
                {saving ? 'Creating...' : 'Create employee'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card style={{ padding: 0 }}>
        <EmployeeList
          employees={displayEmployees}
          loading={loading}
          highlightEmail={highlightEmail}
          emptyAction={
            canCreate ? <Button onClick={() => setShowForm(true)}>Add employee</Button> : null
          }
        />
      </Card>

      {total > employees.length && (
        <p style={{ color: '#6b7280', fontSize: '0.875rem' }}>
          Showing the first {employees.length} of {total} employees.
        </p>
      )}

      {inviteOpen && (
        <InviteEmployeeModal
          roles={roles}
          onClose={() => setInviteOpen(false)}
          onSubmit={handleInvite}
        />
      )}
    </div>
  );
}

const inputStyle = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid #d1d5db',
  borderRadius: 6,
  font: 'inherit',
};

export default Employees;