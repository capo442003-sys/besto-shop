import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { logoSrc, useStoreSettings } from '../context/StoreSettingsContext';
import api from '../api/client';
import {
  BRAND_NAME,
  BRAND_APP_NAME,
  BRAND_PHONE,
  BRAND_PHONE_TEL,
} from '../config/brandAssets';

const SLIDE_INTERVAL_MS = 8000;
const DEFAULT_BACKDROP = '/brand/login-bg.jpg';

function loginErrorMessage(err) {
  if (!err.response) {
    return 'Serveur inaccessible. Vérifiez votre connexion ou relancez BESTO SHOP.';
  }
  if (err.response?.status === 503) {
    return err.response?.data?.message || 'PostgreSQL indisponible — démarrez la base de données';
  }
  return err.response?.data?.message || 'Identifiant ou mot de passe incorrect';
}

/** Découpe le nom de la boutique pour l'enseigne : « BESTO SHOP » → BESTO + SHOP. */
function signParts(name) {
  const clean = String(name || BRAND_NAME || 'BESTO SHOP').trim().toUpperCase();
  const idx = clean.search(/[\s.]/);
  if (idx <= 0) return [clean, ''];
  return [clean.slice(0, idx), clean.slice(idx + 1).trim()];
}

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [opened, setOpened] = useState(false);
  const [apiDown, setApiDown] = useState(false);
  const [healthMsg, setHealthMsg] = useState('');
  const [healthChecking, setHealthChecking] = useState(true);
  const [slideIndex, setSlideIndex] = useState(0);
  const { login, user, loading: authLoading } = useAuth();
  const { store } = useStoreSettings();
  const navigate = useNavigate();

  const bust = store?.updated_at;

  const backdrops = useMemo(() => {
    const custom = [1, 2, 3]
      .map((n) => logoSrc(store?.[`login_image_${n}_url`], bust))
      .filter(Boolean);
    return custom.length > 0 ? custom : [DEFAULT_BACKDROP];
  }, [store, bust]);

  useEffect(() => {
    // Pendant une connexion en cours, on laisse la pancarte se retourner
    // avant d'entrer (la navigation est faite par handleSubmit).
    if (!authLoading && user && !loading) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate, loading]);

  useEffect(() => {
    let first = true;
    // Le bandeau « Vérification… » ne s'affiche qu'au premier contrôle :
    // les contrôles suivants se font en silence (plus de clignotement).
    const checkHealth = () => {
      if (first) setHealthChecking(true);
      first = false;
      api.get('/health', { validateStatus: () => true })
        .then((r) => {
          const dbDown = r.status === 503 || r.data?.db === 'down' || r.data?.status === 'degraded';
          const serverDown = r.status === 0 || (r.status >= 500 && r.status !== 503);
          if (serverDown) {
            setApiDown(true);
            setHealthMsg('Erreur serveur — réessayez dans un instant');
            return;
          }
          setApiDown(dbDown);
          setHealthMsg(
            dbDown
              ? (r.data?.message || 'PostgreSQL inaccessible — vérifiez DATABASE_URL dans backend/.env')
              : ''
          );
        })
        .catch(() => {
          setApiDown(true);
          setHealthMsg('Serveur inaccessible — vérifiez votre connexion ou relancez BESTO SHOP');
        })
        .finally(() => setHealthChecking(false));
    };
    checkHealth();
    const t = setInterval(checkHealth, 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (backdrops.length <= 1) return undefined;
    const timer = setInterval(() => {
      setSlideIndex((i) => (i + 1) % backdrops.length);
    }, SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [backdrops.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
      try {
        localStorage.setItem('bmb_login_seen', '1');
      } catch {
        /* ignore */
      }
      // La pancarte se retourne sur « OUVERT » avant d'entrer dans la boutique.
      setOpened(true);
      setTimeout(() => navigate('/'), 650);
    } catch (err) {
      setError(loginErrorMessage(err));
      if (!err.response) setApiDown(true);
      setLoading(false);
    }
  };

  const onPasswordKey = (e) => {
    if (typeof e.getModifierState === 'function') setCapsLock(e.getModifierState('CapsLock'));
  };

  const [signA, signB] = signParts(store?.store_name);
  const contactEmail = store?.email || 'contact@bestoshop.app';
  const serverOk = !healthChecking && !apiDown;

  return (
    <div className="vitrine">
      <div className="vitrine__backdrops" aria-hidden="true">
        {backdrops.map((src, i) => (
          <div
            key={src}
            className={`vitrine__backdrop${i === slideIndex % backdrops.length ? ' is-active' : ''}`}
            style={{ backgroundImage: `url("${src}")` }}
          />
        ))}
        <div className="vitrine__glass" />
      </div>

      <header className="vitrine__enseigne">
        <h1 className="vitrine__sign">
          {signA}
          {signB ? <><span className="vitrine__sign-dot">.</span>{signB}</> : null}
        </h1>
      </header>
      <div className="vitrine__store" aria-hidden="true" />

      <main className="vitrine__scene">
        <svg className="vitrine__string" width="300" height="70" viewBox="0 0 300 70" aria-hidden="true">
          <path d="M150 4 L40 68 M150 4 L260 68" />
          <circle cx="150" cy="6" r="5" />
        </svg>

        <form
          className={`pancarte${opened ? ' pancarte--open' : ''}${error ? ' pancarte--shake' : ''}`}
          onSubmit={handleSubmit}
          aria-label={`Connexion à ${BRAND_APP_NAME}`}
        >
          <div className="pancarte__head">
            <span className="pancarte__state" aria-live="polite">{opened ? 'OUVERT' : 'FERMÉ'}</span>
            <span className="pancarte__hint">
              {opened ? 'Bonne journée !' : <>Connectez-vous pour<br />retourner la pancarte ↻</>}
            </span>
          </div>
          <div className="pancarte__rule" />

          {(healthChecking || apiDown) && (
            <div className={`pancarte__status${healthChecking ? '' : ' pancarte__status--down'}`} role="status">
              <span className="pancarte__status-dot" aria-hidden />
              {healthChecking ? 'Vérification du serveur…' : (healthMsg || 'Serveur ou base de données indisponible')}
            </div>
          )}

          {error && <div className="pancarte__error" role="alert">{error}</div>}

          <label className="pancarte__field" htmlFor="login-username">
            <small>Identifiant</small>
            <input
              id="login-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
              autoComplete="username"
              placeholder="nom.utilisateur"
            />
          </label>

          <label className="pancarte__field" htmlFor="login-password">
            <small>Mot de passe</small>
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyUp={onPasswordKey}
              onKeyDown={onPasswordKey}
              required
              autoComplete="current-password"
              placeholder="Votre mot de passe"
            />
            <button
              type="button"
              className="pancarte__toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            >
              {showPassword ? 'Masquer' : 'Afficher'}
            </button>
          </label>
          {capsLock && <div className="pancarte__caps">Majuscules activées</div>}

          <button type="submit" className="pancarte__submit" disabled={loading}>
            {loading && !opened && <span className="pancarte__spinner" aria-hidden />}
            {opened ? 'Boutique ouverte' : loading ? 'Ouverture…' : 'Passer à OUVERT'}
            {!loading && <span aria-hidden className="pancarte__flip">↻</span>}
          </button>

          <div className="pancarte__foot">
            <a href={`mailto:${contactEmail}?subject=Mot de passe oublié`}>Mot de passe oublié ?</a>
            <span className={`pancarte__server${serverOk ? ' is-ok' : ''}`}>
              <i aria-hidden />{serverOk ? 'Serveur en ligne' : 'Hors ligne'}
            </span>
          </div>
        </form>

        <p className="vitrine__contact">
          Pas encore de compte ?{' '}
          {BRAND_PHONE ? (
            <>
              <a href={`tel:${BRAND_PHONE_TEL}`}>Appelez le {BRAND_PHONE}</a>
              {' · '}
            </>
          ) : null}
          <a href={`mailto:${contactEmail}?subject=Demande d'accès BESTO SHOP`}>Nous contacter</a>
        </p>
      </main>
    </div>
  );
}
