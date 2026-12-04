import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from './api.js';

// Discard a previous account's response immediately, including during a new request.
export function useApiResource(path, { keepPreviousData = false } = {}) {
  const { user, loading: authLoading } = useAuth();
  const account = `${user?.id || 'guest'}|${user?.role || ''}|${user?.buyerProfile?.status || ''}`;
  const scope = `${account}|${path?.split('?')[0] || ''}`;
  const key = `${account}|${path}`;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ key: '', data: null, loading: true, error: null });
  useEffect(() => {
    if (authLoading || !path) return;
    let active = true;
    setState(previous => ({
      key, scope, loading: true, error: null,
      data: keepPreviousData && previous.scope === scope ? previous.data : null,
    }));
    apiRequest(path)
      .then((data) => {
        if (active) setState({ key, scope, data, loading: false, error: null });
      })
      .catch((error) => {
        if (active) setState({ key, data: null, loading: false, error });
      });
    return () => {
      active = false;
    };
  }, [path, key, scope, keepPreviousData, authLoading, revision]);
  return {
    ...(!path
      ? { data: null, loading: false, error: null }
      : state.key === key && !authLoading
        ? state
        : { data: !authLoading && keepPreviousData && state.scope === scope ? state.data : null, loading: true, error: null }),
    replaceData: (data) => setState((current) =>
      current.key === key ? { key, scope, data, loading: false, error: null } : current,
    ),
    reload: () => setRevision((value) => value + 1),
  };
}
