import { useCallback, useEffect, useMemo, useReducer } from 'react';
import { AuthContext } from './authContext.js';
import { authReducer, initialAuthState } from './authReducer.js';
import { authService } from '../services/authService.js';
import { setUnauthorizedHandler } from '../services/apiClient.js';
import { sessionEndReason } from '../services/sessionErrors.js';
import { tokenStorage } from '../services/tokenStorage.js';

export default function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(authReducer, undefined, () => initialAuthState(tokenStorage.get()));

  const endSession = useCallback((reason = null) => {
    tokenStorage.clear();
    dispatch({ type: 'SIGNED_OUT', reason });
  }, []);

  // On first load, check that a saved token is still valid and fetch the user.
  useEffect(() => {
    const savedToken = tokenStorage.get();
    if (!savedToken) return undefined;

    let cancelled = false;
    authService
      .getMe(savedToken)
      .then(({ user }) => {
        if (!cancelled) dispatch({ type: 'SESSION_LOADED', user });
      })
      .catch((err) => {
        if (cancelled) return;
        const reason = sessionEndReason(err, true);
        // Expired, foreign or revoked token: forget it. If the server is merely
        // unreachable, keep the token so a refresh can try again.
        if (reason) endSession(reason);
        else dispatch({ type: 'SESSION_UNAVAILABLE' });
      });

    return () => {
      cancelled = true;
    };
  }, [endSession]);

  // Any later request that comes back with "your login is over" signs the person out,
  // whichever part of the app made the request.
  useEffect(() => {
    setUnauthorizedHandler((reason) => endSession(reason));
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  const login = useCallback(async (credentials) => {
    try {
      const { token } = await authService.login(credentials);
      // The login response has no permissions; /me does. Load it before storing anything,
      // so a half-finished login never leaves a token behind.
      const { user } = await authService.getMe(token);
      tokenStorage.set(token);
      dispatch({ type: 'SIGNED_IN', token, user });
    } catch (err) {
      dispatch({ type: 'REASON_CLEARED' });
      throw err;
    }
  }, []);

  const register = useCallback((details) => authService.register(details), []);

  const logout = useCallback(() => endSession(null), [endSession]);

  const value = useMemo(
    () => ({
      user: state.user,
      token: state.token,
      status: state.status,
      signOutReason: state.signOutReason,
      login,
      register,
      logout,
    }),
    [state, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}