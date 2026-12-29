
import { useCallback, useEffect, useState } from 'react';
import Button from '../components/ui/Button.jsx';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Alert from '../components/ui/Alert.jsx';
import LoadingState from '../components/ui/LoadingState.jsx';
import useAuth from '../hooks/useAuth.js';
import { employeesService } from '../services/employeesService.js';

const initialForm = { name: '', email: '', password: '', roleId: '' };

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

  // Initial employee and role loading
  useEffect(() => {
    let active = true;

    async function fetchInitialData() {
      try {
        const [employeeData, roleData] = await Promise.all([
          employeesService.list(token),
          employeesService.listRoles(token),
        ]);

        if (!active) return;

        const availableRoles = roleData.roles || [];

        setEmployees(employeeData.employees || []);
        setRoles(availableRoles);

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
          setError(err.message || 'Unable to load employees.');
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
  }, [token]);

  // Refresh employee list after creating an employee
  const loadEmployees = useCallback(async () => {
    try {
      const [employeeData, roleData] = await Promise.all([
        employeesService.list(token),
        employeesService.listRoles(token),
      ]);

      setEmployees(employeeData.employees || []);
      setRoles(roleData.roles || []);
    } catch (err) {
      setError(err.message || 'Unable to refresh employees.');
    }
  }, [token]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setSuccess('');
    setSaving(true);

    try {
      const result = await employeesService.create(form, token);

      setSuccess(`${result.employee.name} was added successfully.`);

      setForm({
        ...initialForm,
        roleId:
          roles.find((role) => role.name === 'Viewer')?.id ||
          roles[0]?.id ||
          '',
      });

      setShowForm(false);

      await loadEmployees();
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
            <Button
              onClick={() => {
                setShowForm((value) => !value);
                setError('');
              }}
            >
              {showForm ? 'Cancel' : 'Add employee'}
            </Button>
          ) : null
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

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

      <Card>
        {loading ? (
          <LoadingState message="Loading employees..." />
        ) : employees.length === 0 ? (
          <EmptyState
            title="No employees yet"
            description="Add an employee to get started."
            action={
              canCreate ? (
                <Button onClick={() => setShowForm(true)}>
                  Add employee
                </Button>
              ) : null
            }
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
              }}
            >
              <thead>
                <tr>
                  {[
                    'Name',
                    'Email',
                    'Role',
                    'Employment Type',
                    'Department',
                    'Status',
                  ].map((heading) => (
                    <th key={heading} style={cellStyle}>
                      {heading}
                    </th>
                  ))} 
                </tr>
              </thead>

              <tbody>
                {employees.map((employee) => (
                  <tr key={employee.id}>
                    <td style={cellStyle}>{employee.name}</td>

                    <td style={cellStyle}>{employee.email}</td>

                    <td style={cellStyle}>{employee.role}</td>

                    <td style={cellStyle}>
                      {employee.employmentType || 'Not specified'}
                    </td>

                    <td style={cellStyle}>
                      {employee.department || 'Not assigned'}
                    </td>

                    <td style={cellStyle}>
                      {employee.isActive ? 'Active' : 'Inactive'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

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

const cellStyle = {
  padding: '12px 10px',
  borderBottom: '1px solid #e5e7eb',
};

export default Employees;