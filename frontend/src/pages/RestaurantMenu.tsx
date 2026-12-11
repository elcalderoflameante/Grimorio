import { useEffect, useRef, useState } from 'react';
import { restaurantContact as contact } from './restaurantContent';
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
  publicOrderingEnabled: boolean;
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

export default function RestaurantMenu() {
  const [category, setCategory] = useState<string | null>(() => new URLSearchParams(window.location.search).get('categoria'));
  const [directory, setDirectory] = useState<BranchDirectory | null>(null);
  const [branchId, setBranchId] = useState('');
  const [menu, setMenu] = useState<PublicMenuItem[] | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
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
    if (id === branchId) return true;
    if (Object.values(quantities).some(Boolean) && !window.confirm('Cambiar de sucursal vaciará tu carrito. ¿Continuar?')) return false;
    setQuantities({});
    setMenu(null);
    setMenuError(false);
    setCategory(null);
    setBranchId(id);
    return true;
  }

  function findNearest() {
    if (!directory?.defaultBranchId) return;
    const fallback = directory.defaultBranchId;
    const request = ++locationRequest.current;
    const finish = (id: string, message: string) => {
      if (request !== locationRequest.current) return;
      const changed = changeBranch(id);
      setLocating(false);
      setLocationStatus(changed ? message : 'Conservamos tu sucursal y tu carrito.');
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

  const canOrder = branch?.publicOrderingEnabled === true;
  const cart = (menu ?? []).filter(dish => dish.availableForSale && quantities[dish.id] > 0);
  const subtotal = cart.reduce((sum, dish) => sum + Math.round(dish.price * 100) * quantities[dish.id], 0) / 100;
  const itemCount = cart.reduce((sum, dish) => sum + quantities[dish.id], 0);

  function adjustQuantity(id: string, delta: number) {
    setQuantities(current => ({ ...current, [id]: Math.max(0, Math.min(99, (current[id] ?? 0) + delta)) }));
  }

  function sendDeliveryRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branch || !canOrder || !cart.length) return;
    const fields = new FormData(event.currentTarget);
    const address = String(fields.get('address') ?? '').trim();
    const name = String(fields.get('name') ?? '').trim();
    if (!address || !name) return;
    const reference = String(fields.get('reference') ?? '').trim();
    const message = [
      'Hola, quisiera solicitar un pedido a domicilio.',
      `Sucursal: ${branch.name}`,
      ...cart.map(dish => `${quantities[dish.id]} x ${dish.name}`),
      `Subtotal: ${money.format(subtotal)}`,
      `Nombre: ${name}`,
      `Dirección: ${address}`,
      reference && `Referencia: ${reference}`,
      '¿Me confirman la cobertura, el costo de envío y el total?',
    ].filter(Boolean).join('\n');
    window.location.assign(`https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(message)}`);
  }

  const categories = [...new Set(menu?.map(dish => dish.category))];
  const activeCategory = categories.find(name => name.toLowerCase() === category?.toLowerCase());
  const visibleDishes = menu?.filter(dish => !activeCategory || dish.category === activeCategory) ?? [];
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Menú | El Caldero Flameante';
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <main className="caldero-site caldero-menu-page">
      <div className="caldero-menu-top">
        <a href="/" aria-label="Volver al inicio">
          <img src="/restaurant/logo.png" alt="El Caldero Flameante" width="115" />
        </a>
        <a href="/">Volver al inicio</a>
        {canOrder && <a href="#carrito">Carrito ({itemCount})</a>}
      </div>
        <section className="caldero-section" id="sabores" aria-labelledby="flavors-title">
          <div className="caldero-section-heading"><h1 id="flavors-title">Menú</h1></div>
          {branch && <div className="caldero-branch-picker">
            <label>
              Cambiar sucursal
              <select value={branchId} onChange={event => {
                locationRequest.current++;
                setLocating(false);
                setLocationStatus('');
                const id = event.target.value;
                if (!changeBranch(id)) return;
                try { localStorage.setItem(branchPreference, id); } catch { /* Storage may be disabled. */ }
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
          {categories.length > 0 && <div className="caldero-filters" role="group" aria-label="Categorías del menú">
            <button type="button" aria-pressed={!activeCategory} onClick={() => setCategory(null)}>Todo</button>
            {categories.map(name => <button type="button" key={name} aria-pressed={activeCategory === name} onClick={() => setCategory(name)}>{name}</button>)}
          </div>}
          <p className={menu?.length ? 'caldero-sr-only' : 'caldero-menu-note'} role="status">
            {menuError ? 'No pudimos cargar el menú. Puedes consultarlo por WhatsApp.'
              : directory && !branch ? 'Todavía no hay sucursales con menú publicado.'
              : !menu ? 'Cargando el menú…'
              : !menu.length ? 'El menú aún no está disponible en línea.'
              : `${visibleDishes.length} opciones.`}
          </p>
          <div className="caldero-dishes">{visibleDishes.map(dish => <article className="caldero-dish" key={dish.id}>
            {dish.imageUrl && <div className="caldero-dish-photo">
              <img src={resolveMediaUrl(dish.imageUrl)} alt="" loading="lazy" width="1400" height="934" />
            </div>}
            <p className="caldero-dish-note">{dish.category} · {money.format(dish.price)}</p>
            <h3>{dish.name}</h3>
            {dish.description && <p>{dish.description}</p>}
            {canOrder && dish.availableForSale && <button type="button" className="caldero-outline-button" onClick={() => adjustQuantity(dish.id, 1)}>
              Agregar{quantities[dish.id] ? ` (${quantities[dish.id]})` : ''}
            </button>}
            {!dish.availableForSale && <p>No disponible por el momento</p>}
          </article>)}</div>
          <p className="caldero-menu-note"><a href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noreferrer">Consultar por WhatsApp ↗</a></p>
        </section>
      {canOrder && <section className="caldero-section caldero-cart" id="carrito" aria-labelledby="cart-title">
        <h2 id="cart-title">Tu carrito</h2>
        {cart.length === 0 ? <p>Agrega un plato para preparar tu pedido a domicilio.</p> : <>
          <ul>
            {cart.map(dish => <li key={dish.id}>
              <span>{dish.name}</span>
              <div className="caldero-cart-quantity">
                <button type="button" aria-label={`Quitar una unidad de ${dish.name}`} onClick={() => adjustQuantity(dish.id, -1)}>?</button>
                <span>{quantities[dish.id]}</span>
                <button type="button" aria-label={`Agregar una unidad de ${dish.name}`} onClick={() => adjustQuantity(dish.id, 1)}>+</button>
              </div>
            </li>)}
          </ul>
          <p>Subtotal <strong>{money.format(subtotal)}</strong></p>
          <p>Confirmamos por WhatsApp la cobertura, el costo de envío y el total.</p>
          <form key={branchId} onSubmit={sendDeliveryRequest}>
            <label>Nombre<input name="name" autoComplete="name" maxLength={100} required /></label>
            <label>Dirección de entrega<input name="address" autoComplete="street-address" maxLength={250} required /></label>
            <label>Referencia (opcional)<input name="reference" maxLength={200} /></label>
            <button type="submit" className="caldero-button">Continuar por WhatsApp</button>
          </form>
        </>}
      </section>}
    </main>
  );
}
