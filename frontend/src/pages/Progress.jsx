
import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../components/ui/PageHeader.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import useAuth from '../hooks/useAuth.js';
import { peopleService } from '../services/peopleService.js';

export default function Progress() {
  const { user } = useAuth();

  const manager = (user?.permissions || []).includes('progress:manage');

  const [items, setItems] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    userId: '',
    title: '',
    description: '',
    dueDate: '',
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [progressData, employeeData] = await Promise.all([
        peopleService.progress(),
        manager
          ? peopleService.employees()
          : Promise.resolve({ employees: [] }),
      ]);

      setItems(progressData.items || []);
      setEmployees(employeeData.employees || []);
    } catch (err) {
      setError(err.message || 'Unable to load progress.');
    }
  }, [manager]);

  useEffect(() => {
    let active = true;

    async function fetchInitialData() {
      try {
        const [progressData, employeeData] = await Promise.all([
          peopleService.progress(),
          manager
            ? peopleService.employees()
            : Promise.resolve({ employees: [] }),
        ]);

        if (!active) return;

        setItems(progressData.items || []);
        setEmployees(employeeData.employees || []);
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load progress.');
        }
      }
    }

    fetchInitialData();

    return () => {
      active = false;
    };
  }, [manager]);

  const create = async () => {
    setError('');

    if (!form.userId) {
      setError('Please select an employee or intern.');
      return;
    }

    if (form.title.trim().length < 2) {
      setError('Please enter a goal title with at least 2 characters.');
      return;
    }

    setBusy(true);

    try {
      await peopleService.createProgress({
        ...form,
        userId: form.userId,
        title: form.title.trim(),
      });

      setForm({
        userId: '',
        title: '',
        description: '',
        dueDate: '',
      });

      await load();
    } catch (err) {
      setError(err.message || 'Unable to create progress goal.');
    } finally {
      setBusy(false);
    }
  };

  const update = async (item, status) => {
    setError('');

    try {
      await peopleService.updateProgress(item.id, {
        status,
        percentComplete:
          status === 'completed'
            ? 100
            : status === 'in-progress'
              ? 50
              : 0,
      });

      await load();
    } catch (err) {
      setError(err.message || 'Unable to update progress.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Progress"
        description={
          manager
            ? 'Assign goals and track employee or intern development.'
            : 'Your assigned goals and mentor feedback.'
        }
      />

      {error && <p role="alert">{error}</p>}

      {manager && (
        <Card>
          <h3>Assign a development goal</h3>

          <div style={{ display: 'grid', gap: 10, maxWidth: 560 }}>
            <select
              value={form.userId}
              onChange={(event) =>
                setForm({ ...form, userId: event.target.value })
              }
              required
            >
              <option value="">Select employee or intern</option>

              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name} · {employee.employmentType || 'Employee'}
                </option>
              ))}
            </select>

            <input
              placeholder="Goal title"
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
              minLength={2}
              maxLength={120}
              required
            />

            <textarea
              placeholder="Description / expected outcome"
              value={form.description}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
            />

            <label>
              Due date
              <input
                type="date"
                value={form.dueDate}
                onChange={(event) =>
                  setForm({ ...form, dueDate: event.target.value })
                }
              />
            </label>

            <Button
              disabled={
                busy ||
                !form.userId ||
                form.title.trim().length < 2
              }
              onClick={create}
            >
              Assign goal
            </Button>
          </div>
        </Card>
      )}

      <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
        {items.length === 0 ? (
          <Card>
            <p>No progress goals have been assigned yet.</p>
          </Card>
        ) : (
          items.map((item) => (
            <Card key={item.id}>
              <h3>{item.title}</h3>
              <p>{item.description}</p>

              <p>
                Status: <strong>{item.status}</strong> ·{' '}
                {item.percentComplete}%
              </p>

              <div
                style={{
                  height: 8,
                  background: '#e5e7eb',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${item.percentComplete}%`,
                    background: 'var(--color-primary)',
                  }}
                />
              </div>

              {item.dueDate && (
                <p>Due: {new Date(item.dueDate).toLocaleDateString()}</p>
              )}

              {item.mentorFeedback && (
                <p>Mentor feedback: {item.mentorFeedback}</p>
              )}

              {manager && (
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    marginTop: 10,
                  }}
                >
                  <Button onClick={() => update(item, 'in-progress')}>
                    Set in progress
                  </Button>

                  <Button onClick={() => update(item, 'completed')}>
                    Mark completed
                  </Button>
                </div>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
