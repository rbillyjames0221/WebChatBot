
import { useEffect, useState } from 'react';
import { api } from './api';

export function useData<T>(path: string | null, revision = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!path) {
      setData(null); setLoading(false); setError('');
      return;
    }
    setLoading(true);
    api<T>(path).then(result => {
      if (alive) { setData(result); setError(''); }
    }).catch(e => {
      if (alive) setError(e instanceof Error ? e.message : 'Unable to load data.');
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [path, revision, nonce]);
  return { data, error, loading, reload: () => setNonce(v => v + 1), setData };
}
