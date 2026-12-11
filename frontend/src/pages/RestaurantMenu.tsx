import RestaurantFooter from './RestaurantFooter';
import RestaurantWhatsApp from './RestaurantWhatsApp';
import { getCoordinatesFromAddress } from '../utils/geocoding';
import { App, Drawer } from 'antd';
import { LocationMap } from '../components/Branches/LocationMap';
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

function DishOptions({ dish, onAdd }: { dish: PublicMenuItem; onAdd: (options: number[][], quantity: number) => void }) {
  const [quantity, setQuantity] = useState(1);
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
    <div className="caldero-cart-quantity">
      <span>Cantidad</span>
      <button type="button" aria-label="Reducir cantidad" disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}>-</button>
      <span>{quantity}</span>
      <button type="button" aria-label="Aumentar cantidad" disabled={quantity === 99} onClick={() => setQuantity(quantity + 1)}>+</button>
    </div>
    <button type="button" className="caldero-outline-button" disabled={!valid} onClick={() => onAdd(quantities, quantity)}>
      Agregar ? {money.format((dish.price + extra) * quantity)}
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
  deliveryRates?: { maxKm: number; fee: number }[];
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

function distanceKm(latitude: number, longitude: number, targetLatitude: number, targetLongitude: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const a = Math.sin(radians(targetLatitude - latitude) / 2) ** 2
      + Math.cos(radians(latitude)) * Math.cos(radians(targetLatitude))
      * Math.sin(radians(targetLongitude - longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

function nearestBranch(branches: PublicBranch[], latitude: number, longitude: number) {
  let best: PublicBranch | undefined;
  let bestDistance = 5;

  for (const branch of branches) {
    if (branch.latitude === null || branch.longitude === null
      || Math.abs(branch.latitude) > 90 || Math.abs(branch.longitude) > 180) continue;

    const distance = distanceKm(latitude, longitude, branch.latitude, branch.longitude);
    if (distance <= 5 && (!best || distance < bestDistance)) {
      best = branch;
      bestDistance = distance;
    }
  }
  return best;
}

export default function RestaurantMenu() {
  const { notification } = App.useApp();
  const [cartOpen, setCartOpen] = useState(false);
  const [pin, setPin] = useState<{ latitude: number; longitude: number } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [reference, setReference] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [mapVersion, setMapVersion] = useState(0);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const addressRequest = useRef(0);
  const addressInput = useRef<HTMLInputElement>(null);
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
    addressRequest.current++;
    setSearchingAddress(false);
    setPin(null);
    setConfirmed(false);
    setReference('');
    setShowMap(false);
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
  const rates = branch?.deliveryRates ?? [];
  const distance = pin && branch?.latitude != null && branch.longitude != null
    ? distanceKm(branch.latitude, branch.longitude, pin.latitude, pin.longitude)
    : null;
  const deliveryRate = confirmed && distance !== null
    ? [...rates].sort((a, b) => a.maxKm - b.maxKm).find(rate => distance <= rate.maxKm)
    : undefined;
  const total = deliveryRate ? (Math.round(subtotal * 100) + Math.round(deliveryRate.fee * 100)) / 100 : null;
  const requiresQuote = rates.length > 0;
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  function adjustQuantity(key: string, delta: number) {
    setCart(current => current.map(line => line.key === key
      ? { ...line, quantity: Math.min(99, line.quantity + delta) } : line).filter(line => line.quantity > 0));
  }

  function addDish(dish: PublicMenuItem, counts: number[][] = [], quantity = 1) {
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
      ? current.map(line => line.key === key ? { ...line, quantity: Math.min(99, line.quantity + quantity) } : line)
      : [...current, { key, dish, labels, cents, quantity }]);
    setConfiguring(null);
    notification.success({ message: 'Agregado al carrito', description: dish.name, placement: 'topRight' });
  }

  async function searchAddress() {
    const address = addressInput.current?.value.trim();
    if (!address) {
      addressInput.current?.focus();
      return;
    }
    const request = ++addressRequest.current;
    setSearchingAddress(true);
    const result = await getCoordinatesFromAddress(`${address}, Ecuador`);
    if (request !== addressRequest.current) return;
    setSearchingAddress(false);
    setShowMap(true);
    if (!result) {
      notification.info({ message: 'Puedes marcar la dirección directamente en el mapa' });
      return;
    }
    setPin(result);
    setConfirmed(false);
    setMapVersion(version => version + 1);
  }

  function sendDeliveryRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!branch || !canOrder || !cart.length || (requiresQuote && !deliveryRate)) return;
    const fields = new FormData(event.currentTarget);
    const address = String(fields.get('address') ?? '').trim();
    const name = String(fields.get('name') ?? '').trim();
    if (!address || !name) return;

    const message = [
      'Hola, quisiera solicitar un pedido a domicilio.',
      `Sucursal: ${branch.name}`,
      ...cart.map(line => `${line.quantity} x ${line.dish.name}${line.labels.length ? ` (${line.labels.join("; ")})` : ""}`),
      `Subtotal: ${money.format(subtotal)}`,
      `Nombre: ${name}`,
      `Dirección: ${address}`,
      pin && `Mapa: https://www.google.com/maps?q=${pin.latitude},${pin.longitude}`,
      reference.trim() && `Referencia: ${reference.trim()}`,
      deliveryRate && `Envío: ${money.format(deliveryRate.fee)}`,
      total !== null && `Total: ${money.format(total)}`,
      deliveryRate ? '¿Me confirman el pedido?' : '¿Me confirman la cobertura, el costo de envío y el total?',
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
    <div className="caldero-site caldero-menu-page">
      <header className="caldero-menu-top">
        <a href="/" aria-label="Volver al inicio">
          <img src="/restaurant/logo.png" alt="El Caldero Flameante" width="115" />
        </a>
      {branch && <div className="caldero-branch-picker">
        <label>
          Sucursal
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
        {canOrder && <button type="button" onClick={() => setCartOpen(true)} className="caldero-cart-link" aria-label={`Carrito, ${itemCount} productos`}><ShoppingCartOutlined aria-hidden="true" /> <span>{itemCount}</span></button>}
      </header>
      <main>
        <section className="caldero-section" id="sabores" aria-labelledby="flavors-title">
          <div className="caldero-section-heading"><h1 id="flavors-title">Menú</h1></div>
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
              ? <DishOptions dish={dish} onAdd={(counts, quantity) => addDish(dish, counts, quantity)} />
              : <button type="button" className="caldero-outline-button" onClick={() => {
                setConfiguring(dish.id);
              }}>{dish.modifierGroups?.length ? 'Elegir opciones' : 'Agregar'}</button>)}
            {!dish.availableForSale && <p>No disponible por el momento</p>}
          </article>)}</div>
          <p className="caldero-menu-note"><a href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noreferrer">Consultar por WhatsApp ↗</a></p>
        </section>
      {canOrder && <Drawer title="Tu carrito" open={cartOpen} onClose={() => setCartOpen(false)} width={460}>
        <div className="caldero-cart">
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
          <p>Envío <strong>{deliveryRate ? money.format(deliveryRate.fee) : 'Por confirmar'}</strong></p>
          {total !== null && <p>Total <strong>{money.format(total)}</strong></p>}
          {confirmed && requiresQuote && !deliveryRate && <p role="status">
            {distance === null ? 'No podemos calcular el envío para esta sucursal.' : 'Este punto queda fuera de la cobertura de la sucursal.'}
          </p>}
          <form key={branchId} onSubmit={sendDeliveryRequest}>
            <label>Nombre<input name="name" autoComplete="name" maxLength={100} required /></label>
            <label>Dirección de entrega<input ref={addressInput} onChange={() => { addressRequest.current++; setSearchingAddress(false); setPin(null); setConfirmed(false); }} name="address" autoComplete="street-address" maxLength={250} required /></label>
            <button type="button" disabled={searchingAddress} onClick={() => void searchAddress()}>
              {searchingAddress ? 'Buscando…' : 'Buscar dirección en el mapa'}
            </button>
            <button type="button" onClick={() => setShowMap(value => !value)}>
              {showMap ? 'Ocultar mapa' : 'Marcar punto de entrega en el mapa'}
            </button>
            {showMap && <>
              <p>Toca el mapa para colocar o ajustar el pin.</p>
              <LocationMap key={mapVersion} latitude={pin?.latitude ?? branch?.latitude ?? undefined}
                longitude={pin?.longitude ?? branch?.longitude ?? undefined} height="230px"
                onLocationChange={(latitude, longitude) => { setPin({ latitude, longitude }); setConfirmed(false); }} />
              {pin && <p role="status">Punto de entrega marcado.</p>}
            </>}
            <label>Referencia<input name="reference" maxLength={200} value={reference}
              required={requiresQuote} onChange={event => { setReference(event.target.value); setConfirmed(false); }} /></label>
            {requiresQuote && <button type="button" disabled={!pin || !reference.trim() || confirmed}
              onClick={() => {
                if (addressInput.current?.value.trim() && addressInput.current.reportValidity()) setConfirmed(true);
                else addressInput.current?.focus();
              }}>Confirmar ubicación</button>}
            <button type="submit" className="caldero-button" disabled={requiresQuote && !deliveryRate}>Continuar por WhatsApp</button>
          </form>
        </>}
        </div>
      </Drawer>}
      </main>
      <RestaurantFooter />
      {!cartOpen && <RestaurantWhatsApp />}
    </div>
  );
}
