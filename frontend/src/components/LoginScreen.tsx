import { useState } from 'react';
import { apiLogin, getAuthToken } from '../api';
import { getAuthInfo, type AuthInfo } from '../auth';

interface LoginScreenProps {
  onLoginSuccess: (authInfo: AuthInfo) => void;
}

// Écran de connexion obligatoire (plan-mark8.md action 1) : seul écran
// monté par App.tsx tant qu'aucun token valide n'est confirmé - ni Navbar
// ni Sidebar ni aucune page applicative. Formulaire déplacé depuis
// Navbar.tsx (pas dupliqué - l'ancien bloc "auth-box" avec toggle Connexion/
// formulaire a été retiré de Navbar en même temps que cette extraction).
export default function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiLogin(username, password);
      setPassword('');
      onLoginSuccess(getAuthInfo(getAuthToken()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de connexion');
    }
  };

  return (
    <div className="login-screen">
      <div className="login-box">
        <h1 className="login-logo">
          <span className="login-logo-miami">Miami</span>
          <span className="login-logo-vice">Vice</span>
        </h1>
        <form onSubmit={handleLogin} className="login-form">
          <input
            type="text"
            placeholder="Utilisateur"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
          />
          <input
            type="password"
            placeholder="Mot de passe"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit">Se connecter</button>
          {error && <span className="login-error">{error}</span>}
        </form>
      </div>
    </div>
  );
}
