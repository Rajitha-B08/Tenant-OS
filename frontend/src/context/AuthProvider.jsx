import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './authContext';
import { authService } from '../services/authService';
import { tokenStorage } from '../services/tokenStorage';

export default function AuthProvider({ children }) {
  const [token, setToken] = useState(() => tokenStorage.get());
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() => (tokenStorage.get() ? 'loading' : 'unauthenticated'));

  // On first load, check that a saved token is still valid and fetch the user.
  useEffect(() => {
    const savedToken = tokenStorage.get();
    if (!savedToken) return undefined;

    let cancelled = false;
    authService
      .getMe(savedToken)
      .then(({ user: currentUser }) => {
        if (cancelled) return;
        setUser(currentUser);
        setStatus('authenticated');
      })
      .catch((err) => {
        if (cancelled) return;
        // Expired, tampered or revoked token: forget it. If the server is merely
        // unreachable, keep the token so a refresh can try again.
        if (err.status === 401 || err.status === 403) {
          tokenStorage.clear();
          setToken(null);
        }
        setUser(null);
        setStatus('unauthenticated');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (credentials) => {
  const { token: newToken } = await authService.login(credentials);
  // The login response has no permissions; /me does. Load it before storing anything,
  // so a half-finished login never leaves a token behind.
  const { user: currentUser } = await authService.getMe(newToken);
  tokenStorage.set(newToken);
  setToken(newToken);
  setUser(currentUser);
  setStatus('authenticated');
}, []);

  const register = useCallback((details) => authService.register(details), []);

  const logout = useCallback(() => {
    tokenStorage.clear();
    setToken(null);
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const value = useMemo(
    () => ({ user, token, status, login, register, logout }),
    [user, token, status, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}