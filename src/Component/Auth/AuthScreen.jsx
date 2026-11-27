import React, { useState } from 'react';
import { api } from '../../api';
import './AuthScreen.css';

const modes = [
  { id: 'jwt', label: 'Stateless JWT' },
  { id: 'session', label: 'Redis-backed session' },
  { id: 'denylist', label: 'Short-lived JWT + Redis denylist' },
];

function AuthScreen({ onAuthenticated }) {
  const [email, setEmail] = useState('ada@example.com');
  const [password, setPassword] = useState('password123');
  const [mode, setMode] = useState('denylist');
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const path = registering ? '/api/auth/register' : '/api/auth/login';
      const result = await api(path, {
        method: 'POST',
        body: { email, password, mode },
      });
      onAuthenticated({
        email: result.email,
        mode: result.mode,
        token: result.token || '',
        sessionId: result.sessionId || '',
      });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="auth" onSubmit={submit}>
      <h1>Sign in</h1>
      <label>
        Email
        <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" />
      </label>
      <label>
        Password
        <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" />
      </label>
      <label>
        Auth option
        <select value={mode} onChange={(event) => setMode(event.target.value)}>
          {modes.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
      </label>
      {error && <p className="auth__error">{error}</p>}
      <button type="submit">{registering ? 'Create account' : 'Login'}</button>
      <button type="button" onClick={() => setRegistering((value) => !value)}>
        {registering ? 'Use an existing account' : 'Register instead'}
      </button>
    </form>
  );
}

export default AuthScreen;
