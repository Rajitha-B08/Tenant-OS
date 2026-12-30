
import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../components/ui/PageHeader.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import useAuth from '../hooks/useAuth.js';
import { peopleService } from '../services/peopleService.js';

export default function Attendance() {
  const { user } = useAuth();

  const [records, setRecords] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    userId: '',
    date: new Date().toLocaleDateString('en-CA'),
    status: 'present',
    note: '',
  });

  const canManage = (user?.permissions || []).includes('attendance:manage');
  const canRead = (user?.permissions || []).includes('attendance:read');

  const load = useCallback(async () => {
    try {
      const [attendanceData, employeeData] = await Promise.all([
        peopleService.attendance(),
        canManage
          ? peopleService.employees()
          : Promise.resolve({ employees: [] }),
      ]);

      setRecords(attendanceData.records || []);
      setEmployees(employeeData.employees || []);
    } catch (err) {
      setError(err.message || 'Unable to load attendance.');
    }
  }, [canManage]);

  // Initial data loading
  useEffect(() => {
    let active = true;

    async function fetchInitialData() {
      try {
        const [attendanceData, employeeData] = await Promise.all([
          peopleService.attendance(),
          canManage
            ? peopleService.employees()
            : Promise.resolve({ employees: [] }),
        ]);

        if (!active) return;

        setRecords(attendanceData.records || []);
        setEmployees(employeeData.employees || []);
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load attendance.');
        }
      }
    }

    fetchInitialData();

    return () => {
      active = false;
    };
  }, [canManage]);

  const act = async (fn) => {
    setBusy(true);
    setError('');

    try {
      await fn();
      await load();
    } catch (err) {
      setError(err.message || 'Attendance action failed.');
    } finally {
      setBusy(false);
    }
  };

  const today = new Date().toLocaleDateString('en-CA');

  const own = records.find(
    (record) =>
      String(record.userId) === String(user?.id) &&
      record.dateKey === today
  );

  return (
    <div>
      <PageHeader
        title="Attendance"
        description="Self check-in and check-out, with manager corrections."
      />

      <Card>
        <h3>My attendance today</h3>

        <p>
          {own?.checkIn
            ? `Checked in: ${new Date(own.checkIn).toLocaleTimeString()}`
            : 'Not checked in yet'}
        </p>

        <p>
          {own?.checkOut
            ? `Checked out: ${new Date(own.checkOut).toLocaleTimeString()}`
            : 'Checkout pending'}
        </p>

        <div style={{ display: 'flex', gap: 10 }}>
          <Button
            disabled={busy || !!own?.checkIn}
            onClick={() => act(peopleService.checkIn)}
          >
            Check in
          </Button>

          <Button
            disabled={busy || !own?.checkIn || !!own?.checkOut}
            onClick={() => act(peopleService.checkOut)}
          >
            Check out
          </Button>
        </div>
      </Card>

      {error && <p role="alert">{error}</p>}

      {canRead && (
        <Card>
          <h3>Attendance records</h3>

          {records.length === 0 ? (
            <p>No attendance records found.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table width="100%">
                <thead>
                  <tr>
                    <th align="left">Employee</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Check in</th>
                    <th>Check out</th>
                    <th>Source</th>
                  </tr>
                </thead>

                <tbody>
                  {records.map((record) => (
                    <tr key={record.id}>
                      <td>{record.employee?.name || 'Employee'}</td>
                      <td>{record.dateKey}</td>
                      <td>{record.status}</td>
                      <td>
                        {record.checkIn
                          ? new Date(record.checkIn).toLocaleTimeString()
                          : '—'}
                      </td>
                      <td>
                        {record.checkOut
                          ? new Date(record.checkOut).toLocaleTimeString()
                          : '—'}
                      </td>
                      <td>{record.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {canManage && (
        <Card>
          <h3>Manager attendance correction</h3>

          <p>
            Use the employee list and attendance API to record a correction.
            Changes are audited with the manager identity.
          </p>

          <div style={{ display: 'grid', gap: 10, maxWidth: 520 }}>
            <label>
              Employee
              <select
                value={form.userId}
                onChange={(event) =>
                  setForm({ ...form, userId: event.target.value })
                }
                style={{ display: 'block', width: '100%', padding: 9 }}
              >
                <option value="">Choose employee</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name} ({employee.email})
                  </option>
                ))}
              </select>
            </label>

            <label>
              Date
              <input
                type="date"
                value={form.date}
                onChange={(event) =>
                  setForm({ ...form, date: event.target.value })
                }
                style={{ display: 'block', padding: 9 }}
              />
            </label>

            <label>
              Status
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value })
                }
                style={{ display: 'block', padding: 9 }}
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="leave">Leave</option>
              </select>
            </label>

            <label>
              Note
              <input
                value={form.note}
                onChange={(event) =>
                  setForm({ ...form, note: event.target.value })
                }
                maxLength={300}
                style={{ display: 'block', width: '100%', padding: 9 }}
              />
            </label>

            <Button
              disabled={busy || !form.userId || !form.date}
              onClick={() =>
                act(() => peopleService.saveAttendance(form))
              }
            >
              Save attendance correction
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
