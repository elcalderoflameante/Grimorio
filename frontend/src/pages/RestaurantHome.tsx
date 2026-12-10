import { useEffect, useRef, useState } from 'react';
import { restaurantContact as contact, restaurantMedia } from './restaurantContent';
import PublicLoyaltyLink from '../components/Marketing/PublicLoyaltyLink';
import './RestaurantHome.css';

import { resolveMediaUrl } from '../services/api';

type PublicMenuItem = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  category: string;
  price: number;
  availableForSale: boolean;
};

const money = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });
const menuUrl = `${(import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')}/menu/public`;

type PublicBranch = {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
};

type BranchDirectory = { defaultBranchId: string | null; branches: PublicBranch[] };

const branchPreference = 'caldero-menu-branch';

function readSavedBranch() {
  try { return localStorage.getItem(branchPreference) ?? ''; }
  catch { return ''; }
}

async function fetchPublic<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('Public menu unavailable');
  return response.json();
}

function nearestBranch(branches: PublicBranch[], latitude: number, longitude: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  let best: PublicBranch | undefined;
  let bestDistance = 5;

  for (const branch of branches) {
    if (branch.latitude === null || branch.longitude === null
      || Math.abs(branch.latitude) > 90 || Math.abs(branch.longitude) > 180) continue;

    const a = Math.sin(radians(branch.latitude - latitude) / 2) ** 2
      + Math.cos(radians(latitude)) * Math.cos(radians(branch.latitude))
      * Math.sin(radians(branch.longitude - longitude) / 2) ** 2;
    const distance = 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
    if (distance <= 5 && (!best || distance < bestDistance)) {
      best = branch;
      bestDistance = distance;
    }
  }
  return best;
}

export default function RestaurantHome() {
  const [category, setCategory] = useState<string | null>(null);
  const [directory, setDirectory] = useState<BranchDirectory | null>(null);
  const [branchId, setBranchId] = useState('');
  const [menu, setMenu] = useState<PublicMenuItem[] | null>(null);
  const [menuError, setMenuError] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef(0);
  const branch = directory?.branches.find(item => item.id === branchId);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublic<BranchDirectory>(`${menuUrl}/branches`, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        const saved = readSavedBranch();
        setBranchId(result.branches.some(item => item.id === saved) ? saved : result.defaultBranchId ?? '');
        setDirectory(result);
      })
      .catch(() => { if (!controller.signal.aborted) setMenuError(true); });
    return () => {
      controller.abort();
      locationRequest.current++;
    };
  }, []);

  useEffect(() => {
    if (!branchId) return;
    const controller = new AbortController();
    fetchPublic<PublicMenuItem[]>(`${menuUrl}?branchId=${encodeURIComponent(branchId)}`, controller.signal)
      .then(items => { if (!controller.signal.aborted) setMenu(items); })
      .catch(() => { if (!controller.signal.aborted) setMenuError(true); });
    return () => controller.abort();
  }, [branchId]);

  function changeBranch(id: string) {
    if (id === branchId) return;
    setMenu(null);
    setMenuError(false);
    setCategory(null);
    setBranchId(id);
  }

  function findNearest() {
    if (!directory?.defaultBranchId) return;
    const fallback = directory.defaultBranchId;
    const request = ++locationRequest.current;
    const finish = (id: string, message: string) => {
      if (request !== locationRequest.current) return;
      changeBranch(id);
      setLocating(false);
      setLocationStatus(message);
    };
    const unavailable = () => finish(fallback, 'No pudimos obtener tu ubicación. Mostramos la sucursal predeterminada.');
    if (!navigator.geolocation) {
      unavailable();
      return;
    }
    setLocating(true);
    setLocationStatus('Buscando sucursales cercanas…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const nearest = nearestBranch(directory.branches, coords.latitude, coords.longitude);
      finish(nearest?.id ?? fallback, nearest
        ? `Sucursal cercana: ${nearest.name}.`
        : 'No encontramos sucursales dentro de 5 km. Mostramos la sucursal predeterminada.');
    }, unavailable, { timeout: 8000, maximumAge: 60000 });
  }

  const [menuOpen, setMenuOpen] = useState(false);
  const heroVideo = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      if (preference.matches) heroVideo.current?.pause();
      else void heroVideo.current?.play().catch(() => {});
    };
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  const menuButton = useRef<HTMLButtonElement>(null);
  const categories = [...new Set(menu?.map(dish => dish.category))];
  const activeCategory = categories.find(name => name.toLowerCase() === category?.toLowerCase());
  const visibleDishes = menu?.filter(dish => !activeCategory || dish.category === activeCategory) ?? [];
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'El Caldero Flameante | Hay lugares. Y hay experiencias.';
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <div className="caldero-site" id="inicio">
      <a className="caldero-skip" href="#contenido">Saltar al contenido</a>
      <header className="caldero-header">
        <a href="#inicio" className="caldero-brand" aria-label="El Caldero Flameante, inicio">
          <img src="/restaurant/logo.png" alt="El Caldero Flameante — Fast Food and Grill" width="155" height="109" />
        </a>
        <button ref={menuButton} className="caldero-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="caldero-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? 'Cerrar ✕' : 'Menú ☰'}</button>
        <nav id="caldero-navigation" className={menuOpen ? 'is-open' : ''} aria-label="Navegación principal" onKeyDown={event => {
          if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus(); }
        }}>
          <a href="#sabores" onClick={() => { setCategory(null); setMenuOpen(false); }}>Carta</a>
          <a href="#elixires" onClick={() => setMenuOpen(false)}>Brindar</a>
          <a href="#experiencia" onClick={() => setMenuOpen(false)}>Experiencia</a>
          <PublicLoyaltyLink>Recompensas</PublicLoyaltyLink>
          <a href="#visitanos" onClick={() => setMenuOpen(false)}>Visítanos</a>
        </nav>
      </header>
      <main id="contenido">
        <section className="caldero-hero" aria-labelledby="hero-title">
          <div className="caldero-hero-copy">
            <p className="caldero-eyebrow">✦ MAGIA, FUEGO Y BUENA COMPAÑÍA</p>
            <h1 id="hero-title">Hay lugares.<br />Y hay experiencias.</h1>
            <div className="caldero-ornament" aria-hidden="true"><span />✦<span /></div>
            <p className="caldero-intro">Parrilla, fantasía y un ambiente único en Ecuador. Un restaurante temático donde el buen sabor se vive como una aventura.</p>
            <div className="caldero-actions"><a className="caldero-button" href="#sabores">Ver carta ›</a></div>
          </div>
          <div className="caldero-hero-photo" aria-hidden="true">
            <video ref={heroVideo} muted loop playsInline preload="metadata" poster={restaurantMedia.experiencePoster} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}>
              <source src={restaurantMedia.experienceVideo} type="video/mp4" />
            </video>
          </div>
          <button className="caldero-video-toggle" type="button" onClick={() => {
            if (playing) heroVideo.current?.pause();
            else void heroVideo.current?.play().catch(() => {});
          }}>{playing ? 'Pausar portada' : 'Reproducir portada'}</button>
        </section>
        <div className="caldero-featured" aria-label="Explora nuestros sabores">
          {[
            { category: 'Parrilla', image: 'hamburguesa', label: 'Parrilla y hamburguesas', alt: 'Hamburguesa con alitas y papas' },
            { category: 'Bebidas', image: 'pocion', label: 'Bebidas encantadas', alt: 'Bebida con piña, fresa y gomitas' },
            { category: 'Postres', image: 'waffles', label: 'Dulces encantos', alt: 'Waffles con fresas, crema y chocolate' },
          ].map(feature => <a key={feature.category} href="#sabores" className="caldero-feature" onClick={() => setCategory(feature.category)}>
            <img src={`/restaurant/alquimia/${feature.image}.webp`} alt={feature.alt} width="1400" height="934" loading="lazy" />
            <div><h2>{feature.label}</h2><span className="caldero-feature-link">Descubrir ↗</span></div>
          </a>)}
        </div>
        <section className="caldero-section" id="sabores" aria-labelledby="flavors-title">
          <div className="caldero-section-heading"><div><p className="caldero-eyebrow">EL GRIMORIO DE SABORES</p><h2 id="flavors-title">Nuestros Sabores</h2></div><p>Algo salado. Algo dulce. Algo para brindar.<br />Cada encuentro tiene su combinación.</p></div>
          {branch && <div className="caldero-branch-picker">
            <label>
              Cambiar sucursal
              <select value={branchId} onChange={event => {
                locationRequest.current++;
                setLocating(false);
                setLocationStatus('');
                const id = event.target.value;
                try { localStorage.setItem(branchPreference, id); } catch { /* Storage may be disabled. */ }
                changeBranch(id);
              }}>
                {directory?.branches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {directory?.branches.some(item => item.latitude !== null && item.longitude !== null)
              && <button type="button" className="caldero-outline-button" disabled={locating} onClick={findNearest}>
                Buscar la más cercana
              </button>}
            {branch.address && <p>{branch.address}</p>}
            <p role="status">{locationStatus}</p>
          </div>}
          {categories.length > 0 && <div className="caldero-filters" role="group" aria-label="Categorías de la carta">
            <button type="button" aria-pressed={!activeCategory} onClick={() => setCategory(null)}>Todo</button>
            {categories.map(name => <button type="button" key={name} aria-pressed={activeCategory === name} onClick={() => setCategory(name)}>{name}</button>)}
          </div>}
          <p className={menu?.length ? 'caldero-sr-only' : 'caldero-menu-note'} role="status">
            {menuError ? 'No pudimos cargar la carta. Puedes consultarla por WhatsApp.'
              : directory && !branch ? 'Todavía no hay sucursales con carta publicada.'
              : !menu ? 'Cargando la carta…'
              : !menu.length ? 'La carta aún no está disponible en línea.'
              : `${visibleDishes.length} opciones.`}
          </p>
          <div className="caldero-dishes">{visibleDishes.map(dish => <article className="caldero-dish" key={dish.id}>
            {dish.imageUrl && <div className="caldero-dish-photo">
              <img src={resolveMediaUrl(dish.imageUrl)} alt="" loading="lazy" width="1400" height="934" />
            </div>}
            <p className="caldero-dish-note">{dish.category} · {money.format(dish.price)}</p>
            <h3>{dish.name}</h3>
            {dish.description && <p>{dish.description}</p>}
            {!dish.availableForSale && <p>No disponible por el momento</p>}
          </article>)}</div>
          <p className="caldero-menu-note"><a href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noreferrer">Consultar por WhatsApp ↗</a></p>
        </section>
        <section className="caldero-experience" id="experiencia" aria-labelledby="experience-title">
          <div className="caldero-experience-heading"><p className="caldero-eyebrow">EL CALDERO EXPERIENCE</p><h2 id="experience-title">La magia se vive <em>aquí.</em></h2><p>Un vistazo al ambiente, los sabores y esos momentos que hacen que quieras volver.</p></div>
        </section>
        <section className="caldero-section caldero-drinks" id="elixires" aria-labelledby="drinks-title">
          <div className="caldero-drinks-photo"><img src={restaurantMedia.hero} alt="Bebida del Caldero decorada con frutas y dulces" width="1400" height="934" loading="lazy" /><span className="caldero-drink-mark" aria-hidden="true">✦</span></div>
          <div className="caldero-drinks-copy"><p className="caldero-eyebrow">ALQUIMIA PARA COMPARTIR</p><h2 id="drinks-title">Ponle un poco<br />de magia a tu <em>brindis.</em></h2><p>Colores que llaman la atención. Detalles que se disfrutan. Encuentra esa bebida que convierte una salida cualquiera en un buen recuerdo.</p><a className="caldero-text-link" href="#sabores" onClick={() => setCategory('Bebidas')}>Descubre las bebidas ↗</a><div className="caldero-drinks-signature">Un encuentro. Un brindis. Tu Caldero.</div></div>
        </section>
        <section className="caldero-visit" id="visitanos" aria-labelledby="visit-title">
          <span className="caldero-visit-star" aria-hidden="true">✧</span><p className="caldero-eyebrow">NOS VEMOS EN EL CALDERO</p><h2 id="visit-title">La próxima historia<br />la compartimos <em>contigo.</em></h2>
          <div className="caldero-contact">
            {contact.address && <p className="caldero-address">{contact.address}</p>}{contact.hours && <p>{contact.hours}</p>}
            <div className="caldero-actions">
              {contact.mapsUrl && <a className="caldero-button" href={contact.mapsUrl} target="_blank" rel="noreferrer">Cómo llegar ↗</a>}
              {contact.whatsapp && <a className="caldero-outline-button" href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noreferrer">Escríbenos por WhatsApp ↗</a>}
            </div>
            <div className="caldero-socials" aria-label="Redes sociales">
              {contact.instagramUrl && <a href={contact.instagramUrl} target="_blank" rel="noreferrer">Instagram ↗</a>}
              {contact.facebookUrl && <a href={contact.facebookUrl} target="_blank" rel="noreferrer">Facebook ↗</a>}
              {contact.tiktokUrl && <a href={contact.tiktokUrl} target="_blank" rel="noreferrer">TikTok ↗</a>}
            </div>
          </div>
        </section>
      </main>
      <footer className="caldero-footer"><a href="#inicio"><img src="/restaurant/logo.png" alt="El Caldero Flameante, volver al inicio" width="130" height="91" loading="lazy" /></a><p>Hay lugares. Y hay experiencias.<br /><span>© {new Date().getFullYear()} El Caldero Flameante</span></p></footer>
    </div>
  );
}
