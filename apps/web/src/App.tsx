import { useEffect, useState } from 'react';

type Ready = { ok: boolean; checks: Record<string, 'up' | 'down'> };

export function App() {
  const [ready, setReady] = useState<Ready | 'loading' | 'unreachable'>('loading');

  useEffect(() => {
    const load = () =>
      fetch('/api/ready')
        // A 503 still has a useful JSON body, so we do not check res.ok here.
        .then((res) => res.json() as Promise<Ready>)
        .then(setReady)
        .catch(() => setReady('unreachable'));
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui', maxWidth: 480, margin: '4rem auto' }}>
      <h1>CodeJudge</h1>
      {ready === 'loading' && <p>Checking services…</p>}
      {ready === 'unreachable' && <p>The API is not reachable.</p>}
      {typeof ready === 'object' && (
        <ul>
          <li>api: up</li>
          {Object.entries(ready.checks).map(([name, status]) => <li key={name}>{name}: {status}</li>)}
        </ul>
      )}
    </main>
  );
}
