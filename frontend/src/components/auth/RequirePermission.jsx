import { useHasPermission } from '../../hooks/usePermission';
import './auth.css';

export default function RequirePermission({ permission, children }) {
  const allowed = useHasPermission(permission);

  if (!allowed) {
    return (
      <div className="no-access" role="alert">
        <h1>You don't have access to this page</h1>
        <p>Ask a company administrator if you need it.</p>
      </div>
    );
  }
  return children;
}