export function initialAuthState(savedToken) {
  return {
    token: savedToken || null,
    user: null,
    status: savedToken ? 'loading' : 'unauthenticated',
    signOutReason: null,
  };
}

export function authReducer(state, action) {
  switch (action.type) {
    // A saved token was checked and the server returned the current user.
    case 'SESSION_LOADED':
      return { ...state, user: action.user, status: 'authenticated', signOutReason: null };

    // The server could not be reached, so we do not know. Keep the token for a later try.
    case 'SESSION_UNAVAILABLE':
      return { ...state, user: null, status: 'unauthenticated' };

    case 'SIGNED_IN':
      return { token: action.token, user: action.user, status: 'authenticated', signOutReason: null };

    case 'SIGNED_OUT':
      return { token: null, user: null, status: 'unauthenticated', signOutReason: action.reason ?? null };

    // A failed sign-in attempt must not leave an old "session ended" notice behind.
    case 'REASON_CLEARED':
      return state.signOutReason === null ? state : { ...state, signOutReason: null };

    default:
      return state;
  }
}