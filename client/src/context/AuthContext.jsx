import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getApiErrorMessage, TOKEN_KEY, USER_KEY } from '../utils/api';

const AuthContext = createContext(null);

function persistSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  const login = useCallback(async ({ email, password }) => {
    try {
      const { data } = await api.post('/api/auth/login', { email, password });
      persistSession(data.token, data.user);
      setUser(data.user);
      return data.user;
    } catch (error) {
      throw new Error(getApiErrorMessage(error, 'Unable to sign in with those credentials.'));
    }
  }, []);

  const register = useCallback(
    async ({ name, email, password }) => {
      try {
        await api.post('/api/auth/register', { name, email, password });
        return login({ email, password });
      } catch (error) {
        const message = getApiErrorMessage(error, 'Unable to create your account.');
        const wrapped = new Error(message);
        wrapped.status = error?.response?.status;
        throw wrapped;
      }
    },
    [login],
  );

  useEffect(() => {
    let active = true;
    async function hydrate() {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) {
        if (active) setIsLoading(false);
        return;
      }

      try {
        const { data } = await api.get('/api/auth/me');
        if (active) {
          localStorage.setItem(USER_KEY, JSON.stringify(data));
          setUser(data);
        }
      } catch {
        if (active) {
          clearSession();
          setUser(null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(
    () => ({ user, isLoading, isAuthenticated: Boolean(user), login, register, logout }),
    [user, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
