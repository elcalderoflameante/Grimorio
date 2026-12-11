import { ShoppingCartOutlined } from '@ant-design/icons';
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
  modifierGroups: ModifierGroup[];
};

type ModifierOption = { id: string; name: string; priceDelta: number; isAvailable: boolean };
type ModifierGroup = {
  id: string;
  name: string;
  minSelections: number;
  maxSelections: number;
  isRequired: boolean;
  allowDuplicates: boolean;
  options: ModifierOption[];
};
type CartLine = { key: string; dish: PublicMenuItem; labels: string[]; cents: number; quantity: number };

function DishOptions({ dish, onAdd }: { dish: PublicMenuItem; onAdd: (options: number[][]) => void }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const groups = dish.modifierGroups ?? [];
  const quantities = groups.map(group => group.options.map(option => counts[option.id] ?? 0));
  const totals = quantities.map(values => values.reduce((sum, value) => sum + value, 0));
  const valid = groups.every((group, index) => totals[index] >= (group.isRequired ? Math.max(1, group.minSelections) : totals[index] ? group.minSelections : 0)
    && totals[index] <= group.maxSelections);
  const extra = groups.reduce((sum, group, index) => sum + group.options.reduce(
    (price, option, optionIndex) => price + option.priceDelta * quantities[index][optionIndex], 0), 0);

  return <div className="caldero-dish-options">
    {groups.map((group, index) => <fieldset key={group.id}>
      <legend>{group.name} ({group.isRequired ? 'Obligatorio' : 'Opcional'})</legend>
      <p>Selecciones: {totals[index]} / {group.maxSelections}{group.minSelections > 1 && ` (m?nimo ${group.minSelections})`}</p>
      {group.options.map(option => {
        const count = counts[option.id] ?? 0;
        const label = `${option.name}${option.priceDelta ? ` (${money.format(option.priceDelta)})` : ''}`;
        return group.allowDuplicates && group.maxSelections > 1
          ? <label key={option.id}>{label}
            <input type="number" min={0} max={group.maxSelections - totals[index] + count} value={count}
              disabled={!option.isAvailable} onChange={event => {
                const value = Math.max(0, Math.min(group.maxSelections - totals[index] + count, Math.trunc(Number(event.target.value))));
                setCounts(current => ({ ...current, [option.id]: value }));
              }} />
          </label>
          : <label key={option.id}>
            <input type={group.maxSelections === 1 && group.isRequired ? 'radio' : 'checkbox'} name={`${dish.id}-${group.id}`}
              checked={count > 0} disabled={!option.isAvailable || (!count && group.maxSelections > 1 && totals[index] >= group.maxSelections)}
              onChange={event => {
                const checked = event.target.checked;
                setCounts(current => {
                  const next = { ...current };
                  if (group.maxSelections === 1) group.options.forEach(entry => { next[entry.id] = 0; });
                  next[option.id] = checked ? 1 : 0;
                  return next;
                });
              }} /> {label}
          </label>;
      })}
    </fieldset>)}
    <button type="button" className="caldero-outline-button" disabled={!valid} onClick={() => onAdd(quantities)}>
      Agregar ? {money.format(dish.price + extra)}
    </button>
  </div>;
}

const money = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });
const menuUrl = `${(import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')}/menu/public`;

type PublicBranch = {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  webOrderingEnabled: boolean;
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
  const [cart, setCart] = useState<CartLine[]>([]);
  const [configuring, setConfiguring] = useState<string | null>(null);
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
    if (cart.length > 0 && !window.confirm('Cambiar de sucursal vaciará tu carrito. ¿Continuar?')) return false;
    setCart([]);
    setConfiguring(null);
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

  const canOrder = branch?.webOrderingEnabled === true;
  const subtotal = cart.reduce((sum, line) => sum + line.cents * line.quantity, 0) / 100;
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  function adjustQuantity(key: string, delta: number) {
    setCart(current => current.map(line => line.key === key
      ? { ...line, quantity: Math.min(99, line.quantity + delta) } : line).filter(line => line.quantity > 0));
  }

  function addDish(dish: PublicMenuItem, counts: number[][] = []) {
    const labels: string[] = [];
    let cents = Math.round(dish.price * 100);
    (dish.modifierGroups ?? []).forEach((group, groupIndex) => group.options.forEach((option, optionIndex) => {
      const count = counts[groupIndex]?.[optionIndex] ?? 0;
      if (!count) return;
      labels.push(`${group.name}: ${option.name}${count > 1 ? ` ?${count}` : ''}`);
      cents += Math.round(option.priceDelta * 100) * count;
    }));
    const key = JSON.stringify([dish.id, counts]);
    setCart(current => current.some(line => line.key === key)
      ? current.map(line => line.key === key ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line)
      : [...current, { key, dish, labels, cents, quantity: 1 }]);
    setConfiguring(null);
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
      ...cart.map(line => `${line.quantity} x ${line.dish.name}${line.labels.length ? ` (${line.labels.join("; ")})` : ""}`),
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
        {canOrder && <a href="#carrito" className="caldero-cart-link" aria-label={`Carrito, ${itemCount} productos`}><ShoppingCartOutlined aria-hidden="true" /> <span>{itemCount}</span></a>}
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
          {branch && !canOrder && <p className="caldero-menu-note">Esta sucursal tiene desactivados los pedidos web.</p>}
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
            {canOrder && dish.availableForSale && (configuring === dish.id
              ? <DishOptions dish={dish} onAdd={counts => addDish(dish, counts)} />
              : <button type="button" className="caldero-outline-button" onClick={() => {
                if (dish.modifierGroups?.length) setConfiguring(dish.id);
                else addDish(dish);
              }}>{dish.modifierGroups?.length ? 'Elegir opciones' : 'Agregar'}</button>)}
            {!dish.availableForSale && <p>No disponible por el momento</p>}
          </article>)}</div>
          <p className="caldero-menu-note"><a href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noreferrer">Consultar por WhatsApp ↗</a></p>
        </section>
      {canOrder && <section className="caldero-section caldero-cart" id="carrito" aria-labelledby="cart-title">
        <h2 id="cart-title">Tu carrito</h2>
        {cart.length === 0 ? <p>Agrega un plato para preparar tu pedido a domicilio.</p> : <>
          <ul>
            {cart.map(line => <li key={line.key}>
              <div>
                <strong>{line.dish.name}</strong>
                {line.labels.map(label => <p key={label}>{label}</p>)}
                <p>{money.format(line.cents / 100)} por unidad</p>
              </div>
              <div className="caldero-cart-quantity">
                <button type="button" aria-label={`Quitar una unidad de ${line.dish.name}`} onClick={() => adjustQuantity(line.key, -1)}>-</button>
                <span>{line.quantity}</span>
                <button type="button" aria-label={`Agregar una unidad de ${line.dish.name}`} onClick={() => adjustQuantity(line.key, 1)}>+</button>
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
