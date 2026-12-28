import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import { App as AntApp, Alert, Badge, Button, Card, Checkbox, Col, Divider, Empty, Input, InputNumber, Popconfirm,
  Grid, Modal, Row, Select, Space, Spin, Tabs, Tag, Tooltip, Typography } from 'antd';
import { ArrowLeftOutlined, CheckCircleOutlined, DeleteOutlined, DollarOutlined, EditOutlined,
  MinusOutlined, PlusOutlined, PrinterOutlined, QuestionCircleOutlined, ReloadOutlined, SettingOutlined, SplitCellsOutlined, PercentageOutlined } from '@ant-design/icons';
import AdminOrderItemCorrectionModal from './AdminOrderItemCorrectionModal';
import './OrderEntryRow.css';
import ChangeOrderTableButton from './ChangeOrderTableButton';
import PrintOrderPrebillButton from './PrintOrderPrebillButton';
import ClientPaymentTabs from './ClientPaymentTabs';
import DeliveryControls from './DeliveryControls';
import LoyaltyMemberPicker from '../Marketing/LoyaltyMemberPicker';
import type {
  OrderDto, OrderItemDto, RestaurantTableDto, PaymentMethodConfigDto,
  OrderPaymentDto, AddOrderPaymentDto, CustomerDto, MenuCategoryDto,
  MenuItemDto, CreateOrderItemDto, CreateModifierSelectionDto, CardBankDto, PromotionDto,
  MenuItemAvailabilityDto, EmployeeDto,
} from '../../types';
import { cashApi, employeeApi, menuApi, paymentMethodsApi, posApi } from '../../services/api';
import { formatError } from '../../utils/errorHandler';
import { menuItemName } from '../../utils/menuItemName';
import { createIdempotencyKey } from '../../utils/idempotencyKey';
import { printThermalReceipt } from '../../utils/thermalReceiptPrinter';
import CustomerSelector from '../Billing/CustomerSelector';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { clearPendingPayment, pendingPaymentStorageKey, readPendingPayment } from '../../utils/pendingPayment';
import { allocatePaymentTotal, getPaymentLineTotal as calculatePaymentLineTotal, getGroupedPromotionDiscounts } from '../../utils/orderPaymentPricing';
import { clientAvailableQuantity, createClientPaymentAccount, paidItemQuantities, reconcileClientPayments } from '../../utils/clientPaymentAccounts';
import type { ClientPaymentAccount, SplitRow } from '../../utils/clientPaymentAccounts';

function modifiersLabel(selections: CreateModifierSelectionDto[] | undefined, items: MenuItemDto[], menuItemId: string): string | null {
  if (!selections || selections.length === 0) return null;
  const item = items.find(i => i.id === menuItemId);
  if (!item) return null;
  return selections.map(s => {
    const opt = item.modifierGroups?.flatMap(g => g.options).find(o => o.id === s.modifierOptionId);
    if (!opt) return '';
    return s.quantity > 1 ? `${opt.name} x${s.quantity}` : opt.name;
  }).filter(Boolean).join(', ');
}

const { Title, Text } = Typography;
const PROMOTIONS_CATEGORY_ID = '__promotions__';

const getMissingIngredientNames = (availability?: MenuItemAvailabilityDto) => {
  const names = availability?.components
    .filter(component => !component.allowNegativeStock && component.availableServings < 1)
    .map(component => component.articleName) ?? [];

  if (names.length > 0) return [...new Set(names)];
  return availability?.limitingArticleName ? [availability.limitingArticleName] : [];
};

const formatStock = (quantity?: number | null) => {
  if (quantity === null || quantity === undefined) return 'Sin limite por stock';
  return `Disponible: ${Math.max(0, Math.floor(quantity))}`;
};

const STATUS_COLORS: Record<string, string> = {
  Draft: 'default', Confirmed: 'processing', InPreparation: 'orange',
  Ready: 'cyan', Delivered: 'green', Cancelled: 'red',
};
const STATUS_LABELS: Record<string, string> = {
  Draft: 'Borrador', Confirmed: 'Confirmada', InPreparation: 'En prep.',
  Ready: 'Lista', Delivered: 'Entregada', Cancelled: 'Cancelada',
};
const ITEM_STATUS_COLORS: Record<string, string> = {
  Pending: 'default', InPreparation: 'orange', Ready: 'cyan', Cancelled: 'red',
};
const ITEM_STATUS_LABELS: Record<string, string> = {
  Pending: 'Pendiente', InPreparation: 'En prep.', Ready: 'Listo', Cancelled: 'Cancelado',
};
const ELECTRONIC_DOCUMENT_STATUS_COLORS: Record<string, string> = {
  Pending: 'gold', Sent: 'blue', Authorized: 'green', Rejected: 'red',
};
const ELECTRONIC_DOCUMENT_STATUS_LABELS: Record<string, string> = {
  Pending: 'SRI pendiente', Sent: 'Enviada al SRI', Authorized: 'Autorizada', Rejected: 'Rechazada',
};
const DOC_OPTIONS = [
  { value: 'NotaDeVenta', label: 'Nota de Venta' },
  { value: 'Factura', label: 'Factura (SRI)' },
];
const CARD_TYPE_OPTIONS = [
  { value: 'Debit', label: 'Debito' },
  { value: 'Credit', label: 'Credito' },
];
const CARD_BRAND_OPTIONS = ['Visa', 'Mastercard', 'Diners', 'American Express', 'Discover', 'Otro']
  .map(v => ({ value: v, label: v }));

interface PayLine {
  methodId: string;
  amountTendered: number;
  cardPaymentType?: 'Credit' | 'Debit';
  cardBankId?: string;
  cardBrand?: string;
  authorizationNumber?: string;
  employeeId?: string;
}
interface CartLine {
  menuItemId: string; name: string; price: number; quantity: number;
  modifierUnitPriceDelta?: number;
  promotionId?: string; notes?: string; modifierSelections?: CreateModifierSelectionDto[];
}

interface Props {
  orderId: string;
  table?: RestaurantTableDto;
  branchId: string;
  onClose: () => void;
  onTableUpdated: () => void;
}

export default function TableOrderView({ orderId, table, branchId, onClose, onTableUpdated }: Props) {
  const { message } = AntApp.useApp();
  const screens = Grid.useBreakpoint();
  const isDesktop = !!screens.md;

  const { hasPermission } = useAuth();
  const canCorrectOrderItems = hasPermission(PERMISSIONS.pos.ordersCorrectItems);
  const [correction, setCorrection] = useState<{ item: OrderItemDto; replace: boolean } | null>(null);
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [payments, setPayments] = useState<OrderPaymentDto[]>([]);
  const [methods, setMethods] = useState<PaymentMethodConfigDto[]>([]);
  const [cardBanks, setCardBanks] = useState<CardBankDto[]>([]);
  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [availability, setAvailability] = useState<MenuItemAvailabilityDto[]>([]);
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [selectedPromotionId, setSelectedPromotionId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [modifierTarget, setModifierTarget] = useState<MenuItemDto | null>(null);
  const [modifierBaseLine, setModifierBaseLine] = useState<CartLine | null>(null);
  const [pendingModifiers, setPendingModifiers] = useState<Record<string, number>>({});
  const [modifierError, setModifierError] = useState(false);
  // Observation modal
  const [obsModal, setObsModal] = useState<{ idx: number; obs: string } | null>(null);

  const [showPayModal, setShowPayModal] = useState(false);
  const [payTab, setPayTab] = useState<'single' | 'split'>('single');
  const [singlePayment, setSinglePayment] = useState(() => createClientPaymentAccount(0));
  const [clientAccounts, setClientAccounts] = useState<ClientPaymentAccount[]>([]);
  const [activeClientId, setActiveClientId] = useState(1);
  const clientNumber = useRef(0);
  const [refreshingPayments, setRefreshingPayments] = useState(false);
  const [paymentRefreshError, setPaymentRefreshError] = useState(false);
  const pendingClientId = useRef<number | null>(null);
  const activeClient = clientAccounts.find(account => account.id === activeClientId);
  const currentPayment = payTab === 'split' ? activeClient ?? createClientPaymentAccount(activeClientId) : singlePayment;
  const { docType, customer, splitRows } = currentPayment;
  const defaultMethod = methods[0];
  const defaultPayLine: PayLine | undefined = defaultMethod && (defaultMethod.isCard
    ? { methodId: defaultMethod.id, amountTendered: 0, cardPaymentType: 'Debit', cardBankId: cardBanks[0]?.id, cardBrand: 'Visa', authorizationNumber: '' }
    : { methodId: defaultMethod.id, amountTendered: 0 });
  const payLines = currentPayment.payLines.length ? currentPayment.payLines : defaultPayLine ? [defaultPayLine] : [];
  const updatePaymentField = <K extends 'docType' | 'customer' | 'payLines' | 'splitRows' | 'loyaltyMember' | 'includeDelivery'>(key: K, action: SetStateAction<ClientPaymentAccount[K]>) => {
    const update = (account: ClientPaymentAccount) => {
      if (account.payment) return account;
      const previous = key === 'payLines' ? (account.payLines.length ? account.payLines : payLines) : account[key];
      const value = typeof action === 'function' ? (action as (v: ClientPaymentAccount[K]) => ClientPaymentAccount[K])(previous as ClientPaymentAccount[K]) : action;
      return { ...account, [key]: value };
    };
    if (payTab === 'split') setClientAccounts(accounts => accounts.map(a => a.id === activeClientId ? update(a) : a));
    else setSinglePayment(update);
  };
  const setDocType = (value: string) => updatePaymentField('docType', value);
  const setCustomer = (value: CustomerDto | null) => updatePaymentField('customer', value);
  const setPayLines = (value: SetStateAction<PayLine[]>) => updatePaymentField('payLines', value);
  const setSplitRows = (value: SetStateAction<Record<string, SplitRow>>) => updatePaymentField('splitRows', value);
  const [paying, setPaying] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<AddOrderPaymentDto | null>(null);
  const paymentInFlight = useRef(false);
  const paymentStorageKey = pendingPaymentStorageKey(branchId, orderId);
  const [paymentStorageError, setPaymentStorageError] = useState(false);

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!paymentInFlight.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, []);

  useEffect(() => {
    const restore = () => {
      try {
        setPendingPayment(readPendingPayment(paymentStorageKey));
        setPaymentStorageError(false);
      } catch {
        setPaymentStorageError(true);
      }
    };
    restore();
    const onStorage = (event: StorageEvent) => {
      if (event.key === paymentStorageKey || event.key === null) restore();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [paymentStorageKey]);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [cancellingItemId, setCancellingItemId] = useState<string | null>(null);
  const [editingItemObs, setEditingItemObs] = useState<{ itemId: string; itemName: string; obs: string } | null>(null);
  const [savingItemObs, setSavingItemObs] = useState(false);
  const [cashSessionId, setCashSessionId] = useState<string | undefined>(undefined);
  const canUpdateOrders = hasPermission(PERMISSIONS.pos.ordersUpdate);
  const canCancelOrders = hasPermission(PERMISSIONS.pos.ordersCancel);
  const canChargeOrders = hasPermission(PERMISSIONS.billing.cashCharge);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [orderRes, paymentsRes, methodsRes, banksRes, employeesRes, catsRes, itemsRes, availabilityRes, sessionRes, promosRes] = await Promise.allSettled([
        posApi.getOrden(orderId),
        cashApi.getOrderPayments(orderId),
        paymentMethodsApi.getAll(true),
        paymentMethodsApi.getCardBanks(true),
        employeeApi.getAll(1, 500, true),
        menuApi.getCategories(),
        menuApi.getItems({ activeOnly: true, lightweight: true }),
        menuApi.getAvailability({ activeOnly: true, availableOnly: true }),
        cashApi.getActiveSession(),
        posApi.getPromotions(),
      ]);
      if (orderRes.status === 'fulfilled') {
        setOrder(orderRes.value.data);
        if (paymentsRes.status === 'fulfilled') {
          setClientAccounts(accounts => reconcileClientPayments(accounts, orderRes.value.data, paymentsRes.value.data));
        }
      } else {
        message.error('Error al cargar la orden');
      }
      if (paymentsRes.status === 'fulfilled') setPayments(paymentsRes.value.data);
      setPaymentRefreshError(orderRes.status !== 'fulfilled' || paymentsRes.status !== 'fulfilled');
      if (methodsRes.status === 'fulfilled') setMethods(methodsRes.value.data);
      if (banksRes.status === 'fulfilled') setCardBanks(banksRes.value.data);
      if (employeesRes.status === 'fulfilled') setEmployees(employeesRes.value.data);
      if (catsRes.status === 'fulfilled') {
        setCategories(catsRes.value.data);
        setActiveCategory(current => current ?? catsRes.value.data[0]?.id ?? null);
      }
      if (itemsRes.status === 'fulfilled') {
        let loadedMenuItems = itemsRes.value.data;
        if (orderRes.status === 'fulfilled') {
          const itemIdsWithChoices = [...new Set(orderRes.value.data.items
            .filter(i => i.modifierSelections?.length > 0)
            .map(i => i.menuItemId))];
          if (itemIdsWithChoices.length > 0) {
            const details = await Promise.all(itemIdsWithChoices.map(id => menuApi.getItem(id).then(r => r.data)));
            const detailsById = new Map(details.map(item => [item.id, item]));
            loadedMenuItems = loadedMenuItems.map(item => detailsById.get(item.id) ?? item);
          }
        }
        setMenuItems(loadedMenuItems);
      }
      if (availabilityRes.status === 'fulfilled') setAvailability(availabilityRes.value.data);
      if (promosRes.status === 'fulfilled') setPromotions(promosRes.value.data);
      setCashSessionId(sessionRes.status === 'fulfilled' ? sessionRes.value.data.id : undefined);
    } finally {
      setLoading(false);
    }
  }, [orderId, message]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const alreadyPaid = payments.reduce((s, p) => s + p.orderAmount, 0);
  const paidQtyByItem = paidItemQuantities(payments);
  const hasAmbiguousPayments = payments.some(payment => !payment.items?.length && !payment.deliveryFee);
  const pendingDelivery = Math.max(0, (order?.deliveryFee ?? 0) - payments.reduce((sum, p) => sum + (p.deliveryFee ?? 0), 0));
  const deliveryAssignedElsewhere = clientAccounts.some(a => a.id !== activeClientId && !a.payment && a.includeDelivery);
  const selectedDelivery = payTab === 'split'
    ? currentPayment.includeDelivery && !deliveryAssignedElsewhere ? pendingDelivery : 0
    : pendingDelivery;
  const getPendingItemQty = (itemId: string, quantity: number) =>
    Math.max(0, quantity - (paidQtyByItem[itemId] ?? 0));
  const getClientItemQty = (itemId: string, quantity: number) => clientAvailableQuantity(
    itemId, getPendingItemQty(itemId, quantity), clientAccounts, activeClientId);
  const isItemPaid = (itemId: string) => (paidQtyByItem[itemId] ?? 0) > 0;
  const activeOrderItems = order?.items.filter(item => item.status !== 'Cancelled') ?? [];
  const canCancelWholeOrder = canCancelOrders
    && payments.length === 0
    && activeOrderItems.length > 0
    && activeOrderItems.every(item => item.status === 'Pending');
  const remaining = order ? Math.max(0, order.total - alreadyPaid) : 0;
  const isFullyPaid = remaining <= 0.01;
  const cartSubtotal = cart.reduce((s, l) => s + l.price * l.quantity, 0);
  const availabilityByItemId = useMemo(
    () => new Map(availability.map(item => [item.menuItemId, item])),
    [availability],
  );
  const promotionsByItemId = useMemo(() => {
    const map = new Map<string, PromotionDto[]>();
    for (const item of menuItems) {
      const itemPromotions = promotions.filter(promotion =>
        promotion.isActive &&
        promotion.isCurrentlyActive &&
        (promotion.menuItemIds.includes(item.id) ||
          promotion.menuCategoryIds.includes(item.menuCategoryId)));
      if (itemPromotions.length > 0) map.set(item.id, itemPromotions);
    }
    return map;
  }, [menuItems, promotions]);
  const cartPricing = useMemo(() => {
    const paidIds = new Set(payments.flatMap(p => p.items.map(i => i.orderItemId)));
    const frozenGroups = new Set((order?.items ?? []).filter(i => paidIds.has(i.id) && i.promotionGroupId).map(i => i.promotionGroupId));
    const existing = (order?.items ?? []).filter(i => i.status !== 'Cancelled' && i.promotionGroupId && !frozenGroups.has(i.promotionGroupId));
    const discounts = getGroupedPromotionDiscounts([...existing, ...cart.map(l => ({...l,unitPrice:l.price}))], promotions);
    const delta = discounts.reduce((sum,d) => sum+d,0) - existing.reduce((sum,i) => sum+i.discountAmount,0);
    return { discounts: discounts.slice(existing.length), delta };
  }, [cart, order, payments, promotions]);
  const calculateCartDiscount = (line: CartLine) => cartPricing.discounts[cart.indexOf(line)] ?? 0;
  const cartDiscount = Math.round(cartPricing.delta*100)/100;
  const cartTotal = Math.max(0, cartSubtotal - cartDiscount);

  const getMethod = (id: string) => methods.find(m => m.id === id);
  const hasCardLine = payLines.some(l => getMethod(l.methodId)?.isCard ?? false);
  const getPaymentLineTotal = (item: OrderDto['items'][number], useCardPrice: boolean) =>
    calculatePaymentLineTotal(item, promotions.find(p => p.id === item.promotionId), useCardPrice);
  const getPaymentUnitTotal = (item: OrderDto['items'][number], useCardPrice: boolean) =>
    item.quantity > 0 ? getPaymentLineTotal(item, useCardPrice) / item.quantity : 0;
  const getSelectedPaymentTotal = (item: OrderDto['items'][number], quantity: number) =>
    allocatePaymentTotal(getPaymentLineTotal(item, hasCardLine), item.quantity, paidQtyByItem[item.id] ?? 0, quantity);
  const paymentRemaining = Math.round(activeOrderItems
    .filter(item => getPendingItemQty(item.id, item.quantity) > 0)
    .reduce((sum, item) => sum + getSelectedPaymentTotal(item, getPendingItemQty(item.id, item.quantity)), pendingDelivery) * 100) / 100;
  const splitSubtotal = Math.round(activeOrderItems.reduce((sum, item) => {
    const row = splitRows[item.id];
    const pendingQty = getClientItemQty(item.id, item.quantity);
    const qty = Math.min(row?.qty ?? pendingQty, pendingQty);
    return row?.checked && qty > 0 ? sum + getSelectedPaymentTotal(item, qty) : sum;
  }, selectedDelivery) * 100) / 100;
  const buildLineForMethod = (methodId: string, amountTendered = 0): PayLine => {
    const method = getMethod(methodId);
    return method?.isCard
      ? {
          methodId, amountTendered,
          cardPaymentType: 'Debit',
          cardBankId: cardBanks[0]?.id,
          cardBrand: 'Visa',
          authorizationNumber: '',
        }
      : { methodId, amountTendered };
  };
  const targetAmount = payTab === 'split' ? splitSubtotal : paymentRemaining;
  const totalTendered = payLines.reduce((s, l) => s + (l.amountTendered || 0), 0);
  const totalChange = Math.max(0, totalTendered - targetAmount);
  const hasCashLine = payLines.some(l => getMethod(l.methodId)?.isCash ?? false);
  const tenderCoversAmount = totalTendered >= targetAmount;
  const needsCustomer = docType === 'Factura' && !customer;
  const cardDetailsComplete = payLines.every(l => {
    const method = getMethod(l.methodId);
    if (!method?.isCard) return true;
    return !!l.cardPaymentType && !!l.cardBankId && !!l.cardBrand && !!l.authorizationNumber?.trim();
  });
  const employeeDetailsComplete = payLines.every(l => {
    const method = getMethod(l.methodId);
    return method?.purpose !== 'EmployeePayrollDeduction' || !!l.employeeId;
  });
  const canPay = targetAmount > 0.001 && !needsCustomer && tenderCoversAmount
    && cardDetailsComplete && employeeDetailsComplete && payLines.length > 0
    && !refreshingPayments && !paymentRefreshError && !order?.paidAt
    && order?.status !== 'Cancelled' && order?.status !== 'Draft'
    && (payTab !== 'split' || (!!activeClient && !activeClient.payment && !hasAmbiguousPayments));

  const handlePrintPayment = useCallback(async (paymentId: string) => {
    try {
      const { data } = await cashApi.getThermalReceipt(paymentId);
      printThermalReceipt(data);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } }; message?: string };
      message.error(err?.response?.data?.message ?? err.message ?? 'No se pudo imprimir el comprobante');
    }
  }, [message]);

  const getCartLineCapacity = (line: CartLine): number | null => {
    const item = menuItems.find(menuItem => menuItem.id === line.menuItemId);
    const capacities: number[] = [];
    const itemAvailability = availabilityByItemId.get(line.menuItemId);
    if (itemAvailability?.isTracked) capacities.push(itemAvailability.availableQuantity ?? 0);

    for (const selection of line.modifierSelections ?? []) {
      const option = item?.modifierGroups?.flatMap(group => group.options).find(o => o.id === selection.modifierOptionId);
      if (!option?.isTracked) continue;
      const available = option.availableQuantity ?? 0;
      capacities.push(selection.quantity > 0 ? Math.floor(available / selection.quantity) : 0);
    }

    return capacities.length > 0 ? Math.min(...capacities) : null;
  };

  const ensureItemDetail = async (item: MenuItemDto) => {
    if (!item.hasModifiers || item.modifierGroups?.length > 0) return item;
    const detail = (await menuApi.getItem(item.id)).data;
    setMenuItems(prev => prev.map(current => current.id === detail.id ? detail : current));
    return detail;
  };

  const addToCart = async (item: MenuItemDto, promotionId?: string) => {
    if (!canUpdateOrders) {
      message.warning('No tienes permiso para modificar pedidos');
      return;
    }
    if (isFullyPaid) {
      message.info('La orden ya está pagada. No se pueden agregar más productos.');
      return;
    }
    const itemDetail = await ensureItemDetail(item);
    const itemAvailability = availabilityByItemId.get(itemDetail.id);
    const currentQty = cart
      .filter(line => line.menuItemId === itemDetail.id)
      .reduce((sum, line) => sum + line.quantity, 0);

    if (itemAvailability?.isTracked && !itemAvailability.isAvailable) {
      const missingIngredients = getMissingIngredientNames(itemAvailability);
      message.warning(
        missingIngredients.length > 0
          ? `${itemDetail.name} no tiene stock disponible. Faltan: ${missingIngredients.join(', ')}`
          : `${itemDetail.name} no tiene stock disponible`,
      );
      return;
    }
    if (itemAvailability?.isTracked
      && itemAvailability.availableQuantity !== null
      && itemAvailability.availableQuantity !== undefined
      && currentQty >= itemAvailability.availableQuantity) {
      message.warning(`Solo hay ${Math.floor(itemAvailability.availableQuantity)} disponible(s) de ${itemDetail.name}`);
      return;
    }
    if (itemDetail.modifierGroups?.length > 0) {
      setModifierBaseLine({ menuItemId: itemDetail.id, name: menuItemName(itemDetail.name, itemDetail.generalName), price: itemDetail.price, quantity: 1, promotionId });
      setPendingModifiers({});
      setModifierError(false);
      setModifierTarget(itemDetail);
      return;
    }
    setCart(prev => {
      const existing = prev.findIndex(l => l.menuItemId === itemDetail.id && !l.modifierSelections?.length && l.promotionId === promotionId);
      if (existing >= 0) return prev.map((l, i) => i === existing ? { ...l, quantity: l.quantity + 1 } : l);
      return [...prev, { menuItemId: itemDetail.id, name: menuItemName(itemDetail.name, itemDetail.generalName), price: itemDetail.price, quantity: 1, promotionId }];
    });
  };

  const confirmModifiers = () => {
    if (!modifierTarget || !modifierBaseLine) return;
    const groups = modifierTarget.modifierGroups ?? [];
    const invalid = groups.some(group => {
      const total = group.options.reduce((sum, option) => sum + (pendingModifiers[option.id] ?? 0), 0);
      const min = group.isRequired && group.minSelections === 0 ? 1 : group.minSelections;
      const exceedsStock = group.options.some(option =>
        option.isTracked && (pendingModifiers[option.id] ?? 0) > Math.floor(option.availableQuantity ?? 0));
      return total < min
        || total > group.maxSelections
        || exceedsStock
        || (!group.allowDuplicates && group.options.some(o => (pendingModifiers[o.id] ?? 0) > 1));
    });
    if (invalid) {
      setModifierError(true);
      return;
    }

    const modifierSelections: CreateModifierSelectionDto[] = groups
      .flatMap(group => group.options.map(option => ({ option, quantity: pendingModifiers[option.id] ?? 0 })))
      .filter(x => x.quantity > 0)
      .map(x => ({ modifierOptionId: x.option.id, quantity: x.quantity }));
    const modifierPrice = groups
      .flatMap(group => group.options)
      .reduce((sum, option) => sum + option.priceDelta * (pendingModifiers[option.id] ?? 0), 0);

    setCart(prev => [...prev, {
      ...modifierBaseLine,
      price: modifierBaseLine.price + modifierPrice,
      modifierUnitPriceDelta: modifierPrice,
      modifierSelections,
    }]);
    setModifierTarget(null);
    setModifierBaseLine(null);
    setPendingModifiers({});
    setModifierError(false);
  };

  const updateCartQty = (idx: number, qty: number) => {
    if (qty <= 0) setCart(prev => prev.filter((_, i) => i !== idx));
    else {
      const capacity = getCartLineCapacity(cart[idx]);
      if (capacity !== null && qty > capacity) {
        message.warning(`Solo hay ${Math.floor(capacity)} disponible(s) para esta selección`);
        return;
      }
      setCart(prev => prev.map((l, i) => i === idx ? { ...l, quantity: qty } : l));
    }
  };

  const handleSave = async () => {
    if (!order || cart.length === 0) return;
    if (isFullyPaid) {
      message.info('La orden ya está pagada. No se pueden agregar más productos.');
      setCart([]);
      return;
    }
    setSaving(true);
    try {
      const newItems: CreateOrderItemDto[] = cart.map(l => ({
        menuItemId: l.menuItemId, quantity: l.quantity, promotionId: l.promotionId, notes: l.notes,
        modifierSelections: l.modifierSelections,
      }));

      let itemsPayload: CreateOrderItemDto[];
      if (order.status === 'Draft') {
        // Draft: enviar todos los ítems (reemplaza)
        const existingItems: CreateOrderItemDto[] = order.items.filter(i => i.status !== 'Cancelled').map(i => ({
          menuItemId: i.menuItemId, quantity: i.quantity, promotionId: i.promotionId, notes: i.notes,
          modifierSelections: i.modifierSelections?.map(s => ({
            modifierOptionId: s.modifierOptionId,
            quantity: s.quantity,
          })),
        }));
        itemsPayload = [...existingItems, ...newItems];
      } else {
        // Confirmada/EnPreparación: solo enviar los nuevos (agrega)
        itemsPayload = newItems;
      }

      await posApi.updateItems(order.id, itemsPayload);
      message.success('Ítems agregados');
      setCart([]);
      await loadAll();
      onTableUpdated();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      message.error(err?.response?.data?.message ?? 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const refreshPaymentState = async (confirmed?: OrderPaymentDto, ownerId?: number | null) => {
    setRefreshingPayments(true);
    try {
      const [orderResult, paymentsResult] = await Promise.all([
        posApi.getOrden(orderId), cashApi.getOrderPayments(orderId),
      ]);
      const updatedOrder = orderResult.data;
      const updatedPayments = paymentsResult.data;
      const accounts = reconcileClientPayments(clientAccounts.map(a =>
        confirmed && a.id === ownerId ? { ...a, payment: confirmed } : a), updatedOrder, updatedPayments);
      const paid = paidItemQuantities(updatedPayments);
      const itemsPending = updatedOrder.items.some(i => i.status !== 'Cancelled' && i.quantity > (paid[i.id] ?? 0));
      if (itemsPending && !updatedOrder.paidAt && !accounts.some(a => !a.payment)) {
        accounts.push(createClientPaymentAccount(Math.max(0, ...accounts.map(a => a.id)) + 1));
      }
      if (confirmed && ownerId != null) {
        let next = accounts.find(a => !a.payment && Object.values(a.splitRows).some(r => r.checked));
        next ??= accounts.find(a => !a.payment);
        setActiveClientId(next?.id ?? ownerId);
      } else if (!accounts.some(a => a.id === activeClientId) || !showPayModal) {
        setActiveClientId((accounts.find(a => !a.payment) ?? accounts[0])?.id ?? 1);
      }
      setOrder(updatedOrder);
      setPayments(updatedPayments);
      setClientAccounts(accounts);
      setPaymentRefreshError(false);
      return true;
    } catch (error) {
      setPaymentRefreshError(true);
      message.error(formatError(error));
      return false;
    } finally {
      setRefreshingPayments(false);
    }
  };

  const handlePay = async () => {
    if (paymentInFlight.current || refreshingPayments || !canChargeOrders || !order || paymentStorageError) return;
    if (!pendingPayment && !canPay) return;
    if (!pendingPayment && totalChange > 0 && !hasCashLine) {
      message.warning('Hay excedente pero ningún medio acepta vuelto.');
      return;
    }
    paymentInFlight.current = true;
    setPaying(true);
    let submitted: AddOrderPaymentDto | null = null;
    let confirmedPayment: OrderPaymentDto | null = null;
    let rejected = false;
    const ownerId = pendingPayment ? pendingClientId.current : payTab === 'split' ? activeClientId : null;
    try {
      const stored = readPendingPayment(paymentStorageKey);
      if (stored && stored.idempotencyKey !== pendingPayment?.idempotencyKey) {
        setPendingPayment(stored);
        message.warning('Hay un cobro pendiente de verificar. Revisa el intento antes de continuar.');
        return;
      }
      const dto: AddOrderPaymentDto = stored ?? pendingPayment ?? {
        idempotencyKey: createIdempotencyKey(),
        orderAmount: targetAmount,
        deliveryFee: selectedDelivery,
        deliveryOnly: payTab === 'split' && selectedDelivery > 0 && !order.items.some(item =>
          splitRows[item.id]?.checked && getClientItemQty(item.id, item.quantity) > 0),
        loyaltyMemberId: currentPayment.loyaltyMember?.id,
        documentType: docType,
        customerId: customer?.id,
        cashSessionId,
        items: payTab === 'split'
          ? order.items
              .filter(item => splitRows[item.id]?.checked)
              .map(item => ({
                orderItemId: item.id,
                quantity: Math.min(splitRows[item.id]?.qty ?? 0, getClientItemQty(item.id, item.quantity)),
              }))
              .filter(item => item.quantity > 0)
          : [],
        lines: payLines.map(l => ({
          methodId: l.methodId,
          amountTendered: l.amountTendered,
          cardPaymentType: l.cardPaymentType,
          cardBankId: l.cardBankId,
          cardBrand: l.cardBrand,
          authorizationNumber: l.authorizationNumber?.trim(),
          employeeId: l.employeeId,
        })),
      };
      // Persist the exact request before sending; ambiguous failures must reuse it unchanged.
      localStorage.setItem(paymentStorageKey, JSON.stringify(dto));
      pendingClientId.current = ownerId;
      setPendingPayment(dto);
      submitted = dto;
      const { data: payment } = await cashApi.payOrder(order.id, dto);
      confirmedPayment = payment;
      setPayments(previous => previous.some(p => p.id === payment.id) ? previous : [...previous, payment]);
      if (ownerId != null) setClientAccounts(accounts => accounts.map(a => a.id === ownerId ? { ...a, payment } : a));
      clearPendingPayment(paymentStorageKey, dto.idempotencyKey);
      setPendingPayment(null);
      if (payment.documentType === 'Factura') {
        if (payment.electronicDocumentStatus === 'Authorized') {
          message.success('Cobro registrado y factura autorizada por el SRI');
        } else if (payment.electronicDocumentStatus === 'Rejected') {
          message.warning('Cobro registrado. La factura requiere revisión antes de reenviarla');
        } else {
          message.success('Cobro registrado. La factura se enviará automáticamente al SRI en aproximadamente 5 minutos');
        }
      } else {
        message.success('Cobro registrado');
      }
      setSinglePayment(createClientPaymentAccount(0));
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string; code?: string } } };
      if (confirmedPayment) {
        message.warning('Cobro confirmado. No se pudo limpiar el intento local; al verificarlo se recuperara el mismo pago.');
      } else if (submitted && err.response?.data?.code === 'payment_rejected') {
        rejected = true;
        try {
          clearPendingPayment(paymentStorageKey, submitted.idempotencyKey);
          setPendingPayment(null);
        } catch {
          setPaymentStorageError(true);
        }
        message.error(err.response.data.message ?? 'Cobro rechazado sin registrar cambios.');
      } else {
        message.error(submitted
          ? err.response?.data?.message ?? 'No se pudo confirmar el resultado. Verifica o reintenta el mismo cobro antes de registrar otro.'
          : 'No se pudo guardar el intento de cobro en este navegador. No se envio el pago.');
      }
    } finally {
      if (!confirmedPayment) {
        setPaying(false);
        paymentInFlight.current = false;
      }
    }
    if (confirmedPayment) {
      try {
        await refreshPaymentState(confirmedPayment, ownerId);
        onTableUpdated();
        await handlePrintPayment(confirmedPayment.id);
      } finally {
        setPaying(false);
        paymentInFlight.current = false;
      }
    } else if (rejected) {
      await refreshPaymentState();
    }
  };

  const openPayModal = () => {
    try {
      setPendingPayment(readPendingPayment(paymentStorageKey));
      setPaymentStorageError(false);
      setShowPayModal(true);
      void refreshPaymentState();
    } catch {
      setPaymentStorageError(true);
      message.error('No se puede recuperar el intento local. Revisa los pagos registrados antes de continuar.');
    }
  };

  const handleCancelOrder = async () => {
    if (!order) return;
    setCancellingOrder(true);
    try {
      await posApi.cancelOrder(order.id);
      message.success('Orden cancelada');
      await loadAll();
      onTableUpdated();
      onClose();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      message.error(err?.response?.data?.message ?? 'Error al cancelar la orden');
    } finally {
      setCancellingOrder(false);
    }
  };

  const handleCancelItem = async (orderItemId: string) => {
    setCancellingItemId(orderItemId);
    try {
      await posApi.cancelOrderItem(orderItemId);
      message.success('Item cancelado');
      await loadAll();
      onTableUpdated();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      message.error(err?.response?.data?.message ?? 'Error al cancelar el item');
    } finally {
      setCancellingItemId(null);
    }
  };

  const handleUpdateItemObservation = async () => {
    if (!editingItemObs) return;
    setSavingItemObs(true);
    try {
      await posApi.updateOrderItemNotes(editingItemObs.itemId, editingItemObs.obs || undefined);
      message.success('Observacion actualizada');
      setEditingItemObs(null);
      await loadAll();
      onTableUpdated();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      message.error(err?.response?.data?.message ?? 'Error al actualizar la observacion');
    } finally {
      setSavingItemObs(false);
    }
  };

  if (loading) return <Spin style={{ display: 'block', margin: '80px auto' }} />;
  if (!order) return <Alert type="error" title="No se pudo cargar la orden" />;

  const activePromotions = promotions.filter(promotion => promotion.isActive);
  const selectedPromotion = selectedPromotionId ? promotions.find(promotion => promotion.id === selectedPromotionId) : undefined;
  const promotionValueLabel = (promotion: PromotionDto) => {
    if (promotion.type === 'SecondUnitPercentage') return `2da unidad: ${promotion.discountPercent ?? 0}% desc.`;
    if (promotion.type === 'Percentage') return `${promotion.discountPercent ?? 0}%`;
    if (promotion.type === 'FixedAmount') return `$${(promotion.discountAmount ?? 0).toFixed(2)} desc.`;
    if (promotion.type === 'FixedPrice') return `$${(promotion.fixedPrice ?? 0).toFixed(2)}`;
    return `${promotion.buyQuantity ?? 0}x${promotion.payQuantity ?? 0}`;
  };
  const promotionScheduleLabel = (promotion: PromotionDto) => {
    const days = promotion.daysOfWeekMask === 0 ? 'Todos los dias' : 'Dias configurados';
    const hours = promotion.startsAt && promotion.endsAt
      ? `${promotion.startsAt.slice(0, 5)} - ${promotion.endsAt.slice(0, 5)}`
      : 'Todo el dia';
    return `${days} · ${hours}`;
  };
  const visibleItems = activeCategory === PROMOTIONS_CATEGORY_ID && selectedPromotion
    ? menuItems.filter(item =>
        selectedPromotion.menuItemIds.includes(item.id) ||
        selectedPromotion.menuCategoryIds.includes(item.menuCategoryId))
    : activeCategory
      ? menuItems.filter(i =>
          i.menuCategoryId === activeCategory && i.saleVisibility !== 'PromotionsOnly')
      : menuItems.filter(i => i.saleVisibility !== 'PromotionsOnly');

  const methodOptions = methods.map(m => ({
    value: m.id,
    label: (
      <Space>
        <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: m.color }} />
        {m.name}
      </Space>
    ),
  }));

  const paymentForm = (
    <>
      {hasPermission(PERMISSIONS.marketing.loyaltyUse) && <LoyaltyMemberPicker value={currentPayment.loyaltyMember}
        onChange={member => updatePaymentField('loyaltyMember', member)} />}
      <div style={{ marginBottom: 10 }}>
        <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>Documento</Text>
        <Select
          aria-label="Tipo de comprobante"
          style={{ width: '100%' }}
          options={DOC_OPTIONS}
          value={docType}
          onChange={v => { setDocType(v); if (v === 'NotaDeVenta') setCustomer(null); }}
        />
      </div>

      <div style={{ marginBottom: 12 }}>
        <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
          Cliente{docType === 'Factura' ? <Text type="danger"> *</Text> : ' (opcional)'}
        </Text>
        <CustomerSelector branchId={branchId} value={customer} onChange={setCustomer} />
        {needsCustomer && <Text type="danger" style={{ fontSize: 12 }}>La factura requiere cliente</Text>}
      </div>

      <div style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <Text type="secondary">Medios de pago</Text>
          <Button size="small" icon={<PlusOutlined />}
            onClick={() => setPayLines(prev => [...prev, buildLineForMethod(methods[0].id)])}>
            Agregar
          </Button>
        </div>
        {payLines.map((line, idx) => {
          const m = getMethod(line.methodId);
          const cashLines = payLines.map((l, i) => ({ ...l, i })).filter(l => getMethod(l.methodId)?.isCash);
          const isLastCash = m?.isCash && cashLines.at(-1)?.i === idx;
          const lineChange = isLastCash ? totalChange : 0;
          return (
            <div key={idx} style={{ marginBottom: 8, padding: m?.isCard ? 8 : 0, border: m?.isCard ? '1px solid #f0f0f0' : undefined, borderRadius: 6 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <Select
                  aria-label="Medio de pago"
                  style={{ width: 150, maxWidth: '48%' }}
                  value={line.methodId}
                  onChange={v => setPayLines(prev => prev.map((l, i) => i === idx ? buildLineForMethod(v, l.amountTendered) : l))}
                  options={methodOptions}
                />
                <InputNumber
                  aria-label="Monto recibido"
                  style={{ flex: 1, minWidth: 60 }}
                  prefix="$"
                  min={0}
                  precision={2}
                  placeholder="Monto"
                  value={line.amountTendered || undefined}
                  onChange={v => setPayLines(prev => prev.map((l, i) => i === idx ? { ...l, amountTendered: v ?? 0 } : l))}
                />
                {lineChange > 0 && (
                  <Tooltip title="Vuelto estimado"><Tag color="orange">${lineChange.toFixed(2)}</Tag></Tooltip>
                )}
                {payLines.length > 1 && (
                  <Button size="small" danger icon={<DeleteOutlined />}
                    onClick={() => setPayLines(prev => prev.filter((_, i) => i !== idx))} />
                )}
              </div>
              {m?.isCard && (
                <Row gutter={[6, 6]} style={{ marginTop: 8 }}>
                  <Col xs={12}>
                    <Select
                      style={{ width: '100%' }}
                      value={line.cardPaymentType}
                      options={CARD_TYPE_OPTIONS}
                      onChange={v => setPayLines(prev => prev.map((l, i) => i === idx ? { ...l, cardPaymentType: v } : l))}
                    />
                  </Col>
                  <Col xs={12}>
                    <Select
                      style={{ width: '100%' }}
                      placeholder="Banco"
                      value={line.cardBankId}
                      options={cardBanks.map(b => ({ value: b.id, label: b.name }))}
                      onChange={v => setPayLines(prev => prev.map((l, i) => i === idx ? { ...l, cardBankId: v } : l))}
                    />
                  </Col>
                  <Col xs={12}>
                    <Select
                      style={{ width: '100%' }}
                      placeholder="Tipo"
                      value={line.cardBrand}
                      options={CARD_BRAND_OPTIONS}
                      onChange={v => setPayLines(prev => prev.map((l, i) => i === idx ? { ...l, cardBrand: v } : l))}
                    />
                  </Col>
                  <Col xs={12}>
                    <Input
                      placeholder="Autorizacion"
                      maxLength={50}
                      value={line.authorizationNumber}
                      onChange={e => setPayLines(prev => prev.map((l, i) => i === idx ? { ...l, authorizationNumber: e.target.value } : l))}
                    />
                  </Col>
                </Row>
              )}
              {m?.purpose === 'EmployeePayrollDeduction' && (
                <Select
                  showSearch
                  optionFilterProp="label"
                  style={{ width: '100%', marginTop: 8 }}
                  placeholder="Selecciona el empleado"
                  value={line.employeeId}
                  options={employees.map(employee => ({
                    value: employee.id,
                    label: `${employee.firstName} ${employee.lastName}`.trim(),
                  }))}
                  onChange={value => setPayLines(prev => prev.map((current, i) =>
                    i === idx ? { ...current, employeeId: value } : current))}
                />
              )}
            </div>
          );
        })}
        {!cardDetailsComplete && (
          <Text type="danger" style={{ fontSize: 12 }}>
            Completa banco, tipo y autorizacion de la tarjeta
          </Text>
        )}
        {!employeeDetailsComplete && (
          <Text type="danger" style={{ fontSize: 12 }}>
            Selecciona el empleado al que se descontara el consumo
          </Text>
        )}
        {tenderCoversAmount && totalChange > 0 && !hasCashLine && (
          <Alert type="warning" showIcon title="Agrega línea de efectivo para el vuelto" style={{ marginTop: 6 }} />
        )}
        {!tenderCoversAmount && targetAmount > 0 && (
          <Text type="danger" style={{ fontSize: 12 }}>
            Faltan ${(targetAmount - totalTendered).toFixed(2)} por cubrir
          </Text>
        )}
      </div>
    </>
  );

  const splitSelector = (
    <div style={{ marginBottom: 12 }}>
      {pendingDelivery > 0 && <div style={{ padding: '8px 0' }}>
        <Checkbox checked={selectedDelivery > 0} disabled={deliveryAssignedElsewhere || paying || !!pendingPayment}
          onChange={event => updatePaymentField('includeDelivery', event.target.checked)}>
          Domicilio: ${pendingDelivery.toFixed(2)}{deliveryAssignedElsewhere ? ' (asignado a otro cliente)' : ''}
        </Checkbox>
      </div>}
      <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
        Selecciona los ítems de este cobro:
      </Text>
      <div className="payment-item-head" style={{ color: '#8c8c8c', fontSize: 11 }}>
        <span />
        <span style={{ flex: 1, minWidth: 0 }}>Plato</span>
        <span style={{ width: 68, textAlign: 'right' }}>P. unit.</span>
        <span style={{ width: 60, textAlign: 'right' }}>Cant.</span>
        <span style={{ width: 64, textAlign: 'right' }}>Total</span>
      </div>
      {order.items.filter(i => i.status !== 'Cancelled' && getPendingItemQty(i.id, i.quantity) > 0).map(item => {
        const pendingQty = getClientItemQty(item.id, item.quantity);
        const reservedQty = getPendingItemQty(item.id, item.quantity) - pendingQty;
        const row = splitRows[item.id] ?? { checked: false, qty: pendingQty };
        const selectedQty = Math.min(row.qty, pendingQty);
        const selected = row.checked && pendingQty > 0;
        const fullyAssignedElsewhere = reservedQty > 0 && pendingQty === 0;
        const paymentUnitTotal = getPaymentUnitTotal(item, hasCardLine);
        const optionNames = item.modifierSelections
          ?.map(selection => `${selection.optionName}${selection.quantity > 1 ? ` x${selection.quantity}` : ''}`)
          .join(', ');
        const itemLabel = optionNames ? `${item.itemName} (${optionNames})` : item.itemName;
        return (
          <div key={item.id} className="payment-item-row" style={{
            padding: '6px 8px', marginBottom: 4, borderRadius: 6,
            background: selected ? '#e6f4ff' : fullyAssignedElsewhere ? '#fff2e8' : reservedQty > 0 ? '#fffbe6' : '#fafafa',
            border: `1px solid ${selected ? '#91caff' : fullyAssignedElsewhere ? '#ffbb96' : reservedQty > 0 ? '#ffe58f' : '#f0f0f0'}`,
          }}>
            <Checkbox
              aria-label={`Seleccionar ${item.itemName}`}
              disabled={pendingQty <= 0}
              checked={row.checked && pendingQty > 0}
              onChange={e => setSplitRows(prev => ({
                ...prev,
                [item.id]: {
                  ...prev[item.id],
                  checked: e.target.checked,
                  qty: Math.min(prev[item.id]?.qty ?? pendingQty, pendingQty),
                },
              }))}
            />
            <Tooltip title={reservedQty > 0 ? `${itemLabel} · ${reservedQty} en otros clientes` : itemLabel}>
              <Text className="payment-item-name" style={{ fontSize: 13, color: reservedQty > 0 ? '#873800' : undefined }}>
                {itemLabel}
              </Text>
            </Tooltip>
            <Text className="payment-item-unit" type="secondary" style={{ textAlign: 'right', fontSize: 12, whiteSpace: 'nowrap' }}>
              ${paymentUnitTotal.toFixed(2)}
            </Text>
            {row.checked && pendingQty > 0 ? (
              <InputNumber
                className="payment-item-quantity"
                aria-label={`Cantidad de ${item.itemName}`}
                precision={0}
                size="small" min={1} max={pendingQty} value={selectedQty}
                onChange={v => setSplitRows(prev => ({ ...prev, [item.id]: { ...prev[item.id], qty: Math.max(1, Math.min(Math.floor(v ?? 1), pendingQty)) } }))}
              />
            ) : (
              <Text className="payment-item-quantity" type="secondary" style={{ textAlign: 'right', fontSize: 12 }}>×{pendingQty}</Text>
            )}
            <Text className="payment-item-total" strong style={{ textAlign: 'right', fontSize: 13, whiteSpace: 'nowrap' }}>
              ${getSelectedPaymentTotal(item, row.checked ? selectedQty : pendingQty).toFixed(2)}
            </Text>
          </div>
        );
      })}
    </div>
  );

  return (
    <div style={{
      height: isDesktop ? 'calc(100dvh - 176px)' : 'auto',
      minHeight: isDesktop ? 480 : undefined,
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <Space wrap style={{ maxWidth: '100%' }}>
          <Button icon={<ArrowLeftOutlined />} disabled={paying} onClick={onClose}>{table ? 'Volver al mapa' : 'Volver a pedidos'}</Button>
          <Title level={5} style={{ margin: 0 }}>{order.tableCode ? `Mesa ${order.tableCode}` : order.type === 'Delivery' ? 'Domicilio' : 'Para llevar'}</Title>
          <ChangeOrderTableButton order={order} disabled={paying || saving || !!pendingPayment}
            onChanged={updated => { setOrder(updated); onTableUpdated(); }} />
          <Tag>Orden #{order.number}</Tag>
          <DeliveryControls order={order} locked={alreadyPaid > 0 || !!order.paidAt}
            disabled={paying || saving || !!pendingPayment || refreshingPayments}
            onChanged={updated => { setOrder(updated); onTableUpdated(); }} />
          <Tag color={STATUS_COLORS[order.status]}>{STATUS_LABELS[order.status] ?? order.status}</Tag>
        </Space>
        <Button icon={<ReloadOutlined />} size="small" onClick={loadAll} disabled={paying || refreshingPayments} />
      </div>

      <Row gutter={12} style={{ flex: 1, minHeight: 0 }}>
        {/* LEFT: Category filter + menu items */}
        <Col xs={24} md={14} style={{
          height: isDesktop ? '100%' : 'auto',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          paddingBottom: isDesktop ? 0 : 16,
        }}>
          {isFullyPaid && (
            <Alert
              type="success"
              showIcon
              title="Orden pagada"
              description="La mesa fue liberada y ya no se pueden agregar productos a este pedido."
              style={{ marginBottom: 12 }}
            />
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {activePromotions.length > 0 && (
              <Button
                size="small"
                type={activeCategory === PROMOTIONS_CATEGORY_ID ? 'primary' : 'default'}
                onClick={() => {
                  setActiveCategory(PROMOTIONS_CATEGORY_ID);
                  setSelectedPromotionId(null);
                }}
                style={activeCategory !== PROMOTIONS_CATEGORY_ID ? { borderColor: '#c41d7f', color: '#c41d7f' } : {}}
              >
                Promociones
              </Button>
            )}
            {categories.map(c => (
              <Button
                key={c.id}
                size="small"
                type={activeCategory === c.id ? 'primary' : 'default'}
                onClick={() => {
                  setActiveCategory(c.id);
                  setSelectedPromotionId(null);
                }}
                style={c.color && activeCategory !== c.id ? { borderColor: c.color, color: c.color } : {}}
              >
                {c.name}
              </Button>
            ))}
          </div>

          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignContent: 'flex-start',
            gap: 8,
            flex: isDesktop ? 1 : undefined,
            minHeight: 0,
            overflowY: 'auto',
            maxHeight: isDesktop ? undefined : 380,
          }}>
            {activeCategory === PROMOTIONS_CATEGORY_ID && !selectedPromotionId && activePromotions.map(promotion => (
              <Card
                key={promotion.id}
                size="small"
                hoverable={promotion.isCurrentlyActive}
                onClick={() => promotion.isCurrentlyActive && setSelectedPromotionId(promotion.id)}
                style={{
                  width: 160,
                  cursor: promotion.isCurrentlyActive ? 'pointer' : 'not-allowed',
                  borderColor: promotion.isCurrentlyActive ? '#c41d7f' : '#d9d9d9',
                  background: promotion.isCurrentlyActive ? '#fff0f6' : '#fafafa',
                  opacity: promotion.isCurrentlyActive ? 1 : 0.65,
                }}
                styles={{ body: { padding: '8px 10px' } }}
              >
                <Text strong style={{ display: 'block', fontSize: 13 }}>{promotion.name}</Text>
                <Tag color={promotion.isCurrentlyActive ? 'magenta' : 'default'} style={{ marginTop: 6 }}>
                  {promotionValueLabel(promotion)}
                </Tag>
                <Text type="secondary" style={{ display: 'block', fontSize: 11, marginTop: 4 }}>
                  {promotionScheduleLabel(promotion)}
                </Text>
                {!promotion.isCurrentlyActive && (
                  <Text type="warning" style={{ display: 'block', fontSize: 11, marginTop: 4 }}>
                    No disponible ahora
                  </Text>
                )}
              </Card>
            ))}
            {activeCategory === PROMOTIONS_CATEGORY_ID && selectedPromotionId && (
              <Button size="small" onClick={() => setSelectedPromotionId(null)}>
                Ver promociones
              </Button>
            )}
            {visibleItems.map(item => {
              const inCart = cart.filter(l => l.menuItemId === item.id);
              const cartQty = inCart.reduce((s, l) => s + l.quantity, 0);
              const hasModifiers = item.hasModifiers || item.modifierGroups?.length > 0;
              const itemAvailability = availabilityByItemId.get(item.id);
              const isSoldOut = itemAvailability?.isTracked && !itemAvailability.isAvailable;
              const reachedLimit = itemAvailability?.isTracked
                && itemAvailability.availableQuantity !== null
                && itemAvailability.availableQuantity !== undefined
                && cartQty >= itemAvailability.availableQuantity;
              const missingIngredients = isSoldOut ? getMissingIngredientNames(itemAvailability) : [];
              const stockColor = isSoldOut ? 'red' : reachedLimit ? 'orange' : itemAvailability?.isTracked ? 'green' : 'default';
              const isDisabled = isFullyPaid || !canUpdateOrders || !!isSoldOut || !!reachedLimit;
              return (
                <Card
                  key={item.id}
                  size="small"
                  hoverable={!isDisabled}
                  onClick={() => { void addToCart(item, selectedPromotion?.isCurrentlyActive ? selectedPromotion.id : undefined).catch(e => message.error(formatError(e))); }}
                  style={{
                    width: 130,
                    cursor: isDisabled ? 'not-allowed' : 'pointer',
                    opacity: isSoldOut || isFullyPaid || !canUpdateOrders ? 0.55 : 1,
                    borderColor: cartQty > 0 ? '#1677ff' : undefined,
                    background: cartQty > 0 ? '#e6f4ff' : undefined,
                  }}
                  styles={{ body: { padding: '8px 10px' } }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{item.name}</div>
                  {item.generalName && item.generalName.toLocaleLowerCase() !== item.name.toLocaleLowerCase() && (
                    <div title={item.generalName} style={{ fontSize: 11, color: '#8c8c8c', lineHeight: 1.25, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.generalName}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: '#1677ff', marginTop: 4 }}>${item.price.toFixed(2)}</div>
                  <Tooltip
                    title={missingIngredients.length > 0 ? (
                      <div>
                        <div style={{ fontWeight: 600, marginBottom: 4 }}>Faltan ingredientes:</div>
                        {missingIngredients.map(name => <div key={name}>{name}</div>)}
                      </div>
                    ) : undefined}
                  >
                    <Tag color={stockColor} style={{ fontSize: 10, marginTop: 4, marginInlineEnd: 0 }}>
                      {isSoldOut ? 'Agotado' : formatStock(itemAvailability?.availableQuantity)}
                    </Tag>
                  </Tooltip>
                  {hasModifiers && (
                    <QuestionCircleOutlined style={{ color: '#fa8c16', fontSize: 11, marginTop: 2 }} title="Tiene opciones" />
                  )}
                  {cartQty > 0 && (
                    <Badge count={cartQty} style={{ background: '#1677ff', fontSize: 11 }} />
                  )}
                </Card>
              );
            })}
            {visibleItems.length === 0 && (
              <Empty description="Sin ítems en esta categoría" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ width: '100%' }} />
            )}
          </div>
        </Col>

        {/* RIGHT: Order summary + actions */}
        <Col xs={24} md={10} style={{
          height: isDesktop ? '100%' : 'auto',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
        }}>
          <Card
            size="small"
            title={<Text strong>Pedido #{order.number}</Text>}
            className="pos-order-summary"
            extra={canUpdateOrders && payments.length === 0 && !order.paidAt && cart.length === 0
              && order.items.some(i => i.promotionId && i.status !== 'Cancelled') && (
              <Tooltip title="Recalcular promociones">
                <Button size="small" type="text" icon={<PercentageOutlined />} aria-label="Recalcular promociones"
                  onClick={async () => {
                    try { const res = await posApi.recalculatePromotions(order.id); setOrder(res.data); onTableUpdated(); message.success('Promociones recalculadas.'); }
                    catch (e) { message.error(formatError(e)); }
                  }} />
              </Tooltip>
            )}
            style={{ flex: 1, minHeight: 0, marginBottom: 8, display: 'flex', flexDirection: 'column' }}
            styles={{ body: { flex: 1, minHeight: 0, overflowY: 'auto' } }}
          >
            {order.items.length === 0 && cart.length === 0 ? (
              <Empty description="Sin ítems" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <>
                <div>
                  {order.items.map(item => {
                    const canCancelItem = canCancelOrders
                      && item.status === 'Pending'
                      && !isItemPaid(item.id)
                      && !hasAmbiguousPayments;
                    const canEditItemNotes = canUpdateOrders && item.status === 'Pending';
                    const canCorrectItem = canCorrectOrderItems && !order.paidAt && order.status !== 'Cancelled'
                      && item.status !== 'Cancelled' && !isItemPaid(item.id) && !hasAmbiguousPayments;
                    return (
                    <div key={item.id} style={{ padding: '4px 0' }}>
                      <div style={{ width: '100%', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <Text strong style={{ minWidth: 24, fontSize: 13 }}>{item.quantity}×</Text>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ display: 'block', fontSize: 13, overflowWrap: 'anywhere' }}>{item.itemName}</Text>
                          {!!item.preparationTasks?.length && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4 }}>
                              {item.preparationTasks.map(task => <Text key={task.id} type="secondary" style={{ fontSize: 11 }}>
                                {task.quantity} x {task.itemName} · {ITEM_STATUS_LABELS[task.status] ?? task.status}
                              </Text>)}
                            </div>
                          )}
                          {item.modifierSelections?.length > 0 && (
                            <div>
                              {item.modifierSelections.map((s, i) => (
                                <Tag key={i} color="blue" style={{ fontSize: 11 }}>
                                  {s.quantity > 1 ? `${s.optionName} x${s.quantity}` : s.optionName}
                                </Tag>
                              ))}
                            </div>
                          )}
                          {item.notes && <Text type="secondary" style={{ fontSize: 11 }}>{item.notes}</Text>}
                          {item.promotionName && <Tag color="magenta" style={{ fontSize: 11, whiteSpace: 'normal' }}>{item.promotionName}</Tag>}
                          {item.discountAmount > 0 && <Text style={{ display: 'block', color: '#c41d7f', fontSize: 11 }}>
                            Desc. ${item.discountAmount.toFixed(2)}
                          </Text>}
                          {item.correctionReason && <Text type="secondary" style={{ display: 'block', fontSize: 11, overflowWrap: 'anywhere' }}>
                            {item.correctionDisposition === 'PreparedWaste' ? 'Merma' : 'Error de registro'}: {item.correctionReason}
                          </Text>}
                        </div>
                        <Tag color={ITEM_STATUS_COLORS[item.status]} style={{ fontSize: 11 }}>
                          {ITEM_STATUS_LABELS[item.status] ?? item.status}
                        </Tag>
                        {canEditItemNotes && (
                          <Tooltip title="Editar observacion">
                            <Button
                              size="small"
                              type="text"
                              icon={<EditOutlined />}
                              onClick={() => setEditingItemObs({
                                itemId: item.id,
                                itemName: item.itemName,
                                obs: item.notes ?? '',
                              })}
                            />
                          </Tooltip>
                        )}
                        {canCorrectItem && (item.modifierSelections.length > 0 || menuItems.find(m => m.id === item.menuItemId)?.hasModifiers) && <Tooltip title="Cambiar opciones">
                          <Button size="small" type="text" icon={<SettingOutlined />} aria-label={`Cambiar opciones de ${item.itemName}`}
                            onClick={() => setCorrection({ item, replace: true })} />
                        </Tooltip>}
                        {canCorrectItem && <Tooltip title="Cancelar plato">
                          <Button danger size="small" type="text" icon={<DeleteOutlined />} aria-label={`Cancelar ${item.itemName}`}
                            onClick={() => setCorrection({ item, replace: false })} />
                        </Tooltip>}
                        {canCancelItem && !canCorrectOrderItems && (
                          <Popconfirm
                            title="Cancelar item"
                            description="Se liberara la reserva de inventario de este plato."
                            okText="Si, cancelar"
                            cancelText="No"
                            onConfirm={() => handleCancelItem(item.id)}
                          >
                            <Button
                              danger
                              size="small"
                              type="text"
                              icon={<DeleteOutlined />}
                              loading={cancellingItemId === item.id}
                            />
                          </Popconfirm>
                        )}
                        <Text strong style={{ minWidth: 56, textAlign: 'right', fontSize: 13 }}>
                          ${item.totalPrice.toFixed(2)}
                        </Text>
                      </div>
                    </div>
                    );
                  })}
                </div>

                {cart.length > 0 && (
                  <>
                    <Divider style={{ margin: '8px 0' }}>Nuevos ítems</Divider>
                    {cart.map((line, idx) => {
                      const modifierLabel = modifiersLabel(line.modifierSelections, menuItems, line.menuItemId);
                      const linePromotions = promotionsByItemId.get(line.menuItemId) ?? [];
                      const lineDiscount = calculateCartDiscount(line);
                      const lineTotal = Math.max(0, line.price * line.quantity - lineDiscount);
                      return (
                        <div key={idx} className="pos-order-entry pos-order-entry--new">
                          <div className="pos-order-entry__quantity">
                            <Button size="small" icon={<MinusOutlined />} aria-label={`Disminuir cantidad de ${line.name}`}
                              onClick={() => updateCartQty(idx, line.quantity - 1)} />
                            <Text className="pos-order-entry__quantity-value">{line.quantity}</Text>
                            <Button size="small" icon={<PlusOutlined />} aria-label={`Aumentar cantidad de ${line.name}`}
                              onClick={() => updateCartQty(idx, line.quantity + 1)} />
                          </div>
                          <Text className="pos-order-entry__name">{line.name}</Text>
                          <Text strong className="pos-order-entry__amount">${lineTotal.toFixed(2)}</Text>
                          <div className="pos-order-entry__actions">
                            <Tooltip title={line.notes ? 'Editar observacion' : 'Agregar observacion'}>
                              <Button size="small" type="text" icon={<EditOutlined />} aria-label={`Observacion de ${line.name}`}
                                onClick={() => setObsModal({ idx, obs: line.notes ?? '' })} />
                            </Tooltip>
                            <Tooltip title="Quitar plato">
                              <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label={`Quitar ${line.name}`}
                                onClick={() => updateCartQty(idx, 0)} />
                            </Tooltip>
                          </div>
                          {(modifierLabel || linePromotions.length > 0 || lineDiscount > 0) && (
                            <div className="pos-order-entry__details">
                              {modifierLabel && <Tag color="blue">{modifierLabel}</Tag>}
                              {lineDiscount > 0 && <Tag color="magenta">Desc. ${lineDiscount.toFixed(2)}</Tag>}
                              {linePromotions.length > 0 && (
                                <Select
                                  size="small"
                                  allowClear
                                  placeholder="Promoción"
                                  value={line.promotionId}
                                  options={linePromotions.map(promo => ({ label: promo.name, value: promo.id }))}
                                  onChange={promotionId => setCart(prev => prev.map((current, currentIdx) =>
                                    currentIdx === idx ? { ...current, promotionId } : current))}
                                />
                              )}
                            </div>
                          )}
                          {line.notes && (
                            <Button
                              type="link" size="small" className="pos-order-entry__notes"
                              onClick={() => setObsModal({ idx, obs: line.notes ?? '' })}
                            >
                              Obs: {line.notes}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}

                <Divider style={{ margin: '8px 0' }} />

                {/* Resumen tributario SRI */}
                {(() => {
                  const hasBase15 = order.taxableBase15 > 0;
                  const hasBase0 = order.taxableBase0 > 0;
                  const hasExempt = order.taxableBaseExempt > 0;
                  const hasDiscount = order.discountTotal > 0;
                  const rows: { label: string; value: number; color?: string }[] = [
                    ...((order.deliveryFee ?? 0) > 0 ? [{ label: `Domicilio (IVA ${order.deliveryTaxPercentage ?? 0}% incluido)`, value: order.deliveryFee! }] : []),
                    { label: 'Subtotal', value: order.subtotal },
                    ...(hasDiscount ? [{ label: '(-) Descuentos', value: -order.discountTotal, color: '#ff4d4f' }] : []),
                    ...(hasBase15 ? [{ label: 'Base imponible gravada', value: order.taxableBase15 }] : []),
                    ...(hasBase0 ? [{ label: 'Base imponible 0%', value: order.taxableBase0 }] : []),
                    ...(hasExempt ? [{ label: 'Base exenta', value: order.taxableBaseExempt }] : []),
                    ...(hasBase15 ? [{ label: 'IVA incluido', value: order.iva15, color: '#1677ff' }] : []),
                    ...(order.ice > 0 ? [{ label: 'ICE', value: order.ice, color: '#1677ff' }] : []),
                  ];
                  return (
                    <div style={{ marginBottom: 6 }}>
                      {rows.map((r, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 1 }}>
                          <Text type="secondary" style={{ fontSize: 11 }}>{r.label}</Text>
                          <Text style={{ fontSize: 11, color: r.color }}>
                            {r.value < 0 ? `-$${Math.abs(r.value).toFixed(2)}` : `$${r.value.toFixed(2)}`}
                          </Text>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {cart.length > 0 && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Pedido actual</Text>
                      <Text style={{ fontSize: 12 }}>${order.total.toFixed(2)}</Text>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Nuevos ítems</Text>
                      <Text style={{ fontSize: 12 }}>+${cartTotal.toFixed(2)}</Text>
                    </div>
                    {cartDiscount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text type="secondary" style={{ fontSize: 12 }}>Descuentos nuevos</Text>
                        <Text style={{ fontSize: 12, color: '#c41d7f' }}>-${cartDiscount.toFixed(2)}</Text>
                      </div>
                    )}
                  </>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f0f0f0', paddingTop: 4 }}>
                  <Text strong>Total</Text>
                  <Text strong style={{ fontSize: 15 }}>${(order.total + cartTotal).toFixed(2)}</Text>
                </div>

                {payments.length > 0 && (
                  <>
                    <Divider style={{ margin: '8px 0' }} />
                    {payments.map((p, i) => (
                      <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                        <Space size={4} wrap>
                          <Text type="secondary" style={{ fontSize: 12 }}>Cobro {i + 1}</Text>
                          {p.lines.map((l, li) => (
                            <Tooltip
                              key={li}
                              title={l.employeeName ?? (l.isCard
                                ? [l.cardPaymentType === 'Credit' ? 'Credito' : 'Debito', l.cardBankName, l.cardBrand, l.authorizationNumber].filter(Boolean).join(' - ')
                                : undefined)}
                            >
                              <Tag color={l.methodColor} style={{ fontSize: 11 }}>
                                {l.employeeName ? `${l.methodName}: ${l.employeeName}` : l.methodName}
                              </Tag>
                            </Tooltip>
                          ))}
                          {p.documentType === 'Factura' && (
                            <Tag
                              color={ELECTRONIC_DOCUMENT_STATUS_COLORS[p.electronicDocumentStatus ?? 'Pending']}
                              style={{ fontSize: 11 }}
                            >
                              {ELECTRONIC_DOCUMENT_STATUS_LABELS[p.electronicDocumentStatus ?? 'Pending'] ?? 'Factura'}
                            </Tag>
                          )}
                        </Space>
                        <Space size={4}>
                          <Text style={{ fontSize: 12 }}>${p.orderAmount.toFixed(2)}</Text>
                          <Tooltip title="Imprimir comprobante 80mm">
                            <Button
                              size="small"
                              type="text"
                              icon={<PrinterOutlined />}
                              onClick={() => handlePrintPayment(p.id)}
                            />
                          </Tooltip>
                        </Space>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                      <Text type={isFullyPaid ? 'success' : 'warning'} style={{ fontSize: 12 }}>
                        {isFullyPaid ? 'Pagada completamente' : 'Pendiente'}
                      </Text>
                      <Text strong style={{ color: isFullyPaid ? '#52c41a' : '#faad14', fontSize: 13 }}>
                        ${remaining.toFixed(2)}
                      </Text>
                    </div>
                  </>
                )}
              </>
            )}
          </Card>

          <Space orientation="vertical" style={{ width: '100%' }}>
            {canUpdateOrders && cart.length > 0 && (
              <Button block loading={saving} onClick={handleSave} icon={<PlusOutlined />}>
                Guardar nuevos ítems
              </Button>
            )}
            {canCancelWholeOrder && (
              <Popconfirm
                title="Cancelar orden"
                description={table ? 'Se liberaran las reservas de inventario y la mesa quedara disponible.' : 'Se liberaran las reservas de inventario de esta venta.'}
                okText="Si, cancelar"
                cancelText="No"
                onConfirm={handleCancelOrder}
              >
                <Button block danger loading={cancellingOrder} icon={<DeleteOutlined />}>
                  Cancelar orden
                </Button>
              </Popconfirm>
            )}
            {paymentStorageError && (
              <Alert type="error" showIcon title="No se puede acceder al intento de cobro guardado" />
            )}
            {hasPermission(PERMISSIONS.pos.ordersView) && !['Draft', 'Cancelled'].includes(order.status)
              && !order.paidAt && (order.pendingPaymentTotal ?? remaining) > 0 && (
              <PrintOrderPrebillButton orderId={order.id} customer={customer}
                disabledReason={cart.length > 0 ? 'Guarda los nuevos ítems antes de imprimir la cuenta'
                  : pendingPayment || paymentStorageError || paying ? 'Verifica el cobro pendiente antes de imprimir la cuenta'
                  : saving || cancellingOrder || cancellingItemId ? 'Espera a que termine la operación' : undefined} />
            )}
            {pendingPayment && canChargeOrders ? (
              <Button block type="primary" onClick={openPayModal} icon={<ReloadOutlined />}>
                Verificar cobro pendiente
              </Button>
            ) : isFullyPaid ? (
              <Alert type="success" icon={<CheckCircleOutlined />} title="Orden pagada completamente" showIcon />
            ) : canChargeOrders ? (
              <Button
                type="primary" block size="large" icon={<DollarOutlined />}
                aria-label="Cobrar"
                onClick={openPayModal}
                disabled={methods.length === 0}
              >
                Cobrar
              </Button>
            ) : null}
          </Space>
        </Col>
      </Row>

      {/* Payment modal */}
      <Modal
        className="order-payment-modal"
        title={
          <div className="order-payment-title">
            <Space wrap size={6}>
              <Text strong>Cobrar Orden #{order.number}</Text>
              <Tag>{table?.code ?? 'Mostrador'}</Tag>
            </Space>
            <div className="order-payment-balance">
              <Text type="secondary" style={{ fontSize: 12 }}>{hasCardLine ? 'Pendiente con tarjeta' : 'Total pendiente'}</Text>
              <Space size={6}>
                {hasCardLine && Math.abs(paymentRemaining - remaining) > 0.01 && <Text delete type="secondary">${remaining.toFixed(2)}</Text>}
                <Text strong style={{ fontSize: 16, color: '#faad14' }} aria-label="Saldo pendiente">${paymentRemaining.toFixed(2)}</Text>
              </Space>
            </div>
          </div>
        }
        open={showPayModal}
        onCancel={() => { if (!paymentInFlight.current) setShowPayModal(false); }}
        closable={!paying}
        keyboard={!paying}
        maskClosable={!paying}
        footer={(pendingPayment || (!order.paidAt && (payTab !== 'split' || !activeClient?.payment))) ? <Button
          type="primary" block size="large" loading={paying}
          disabled={paymentStorageError || refreshingPayments || (!pendingPayment && !canPay)} onClick={handlePay} icon={<DollarOutlined />}
        >
          {pendingPayment ? 'Verificar / reintentar cobro' : `Confirmar cobro $${targetAmount.toFixed(2)}`}
        </Button> : null}
        width={640}
        destroyOnHidden
      >
        <Space wrap style={{ marginBottom: 12 }}>
          <Text type="secondary">Cobrado: ${alreadyPaid.toFixed(2)}</Text>
          <Text type="secondary">{payments.length} cobro(s)</Text>
        </Space>
        {paymentRefreshError && <Alert type="error" showIcon title="No se pudo actualizar el saldo y los platos cobrados"
          action={<Button size="small" loading={refreshingPayments} onClick={() => void refreshPaymentState()}>Actualizar</Button>} style={{ marginBottom: 12 }} />}
        {order.paidAt && <Alert type="success" showIcon title="Cuenta saldada. Mesa disponible." style={{ marginBottom: 12 }} />}

        <div inert={paying || refreshingPayments}>
        {pendingPayment ? (
          <Alert type="warning" showIcon
            title={`Cobro pendiente de verificar: $${pendingPayment.orderAmount.toFixed(2)}`}
            description="Se recuperara el pago si ya fue registrado; de lo contrario se reintentara la misma solicitud. No registres otro cobro por este importe."
          />
        ) : <Tabs
          destroyOnHidden
          activeKey={payTab}
          onChange={k => { if (!paymentInFlight.current) setPayTab(k as 'single' | 'split'); }}
          size="small"
          items={[
            {
              key: 'single',
              label: <Space><DollarOutlined />Cobro único</Space>,
              children: order.paidAt ? <Text>Cuenta saldada</Text> : paymentForm,
            },
            {
              key: 'split',
              label: <Space><SplitCellsOutlined />Cuenta dividida</Space>,
              children: (
                <ClientPaymentTabs accounts={clientAccounts} activeId={activeClientId} subtotal={splitSubtotal} disabled={paying || refreshingPayments}
                  canAdd={!isFullyPaid && !order.paidAt}
                  onChange={setActiveClientId}
                  onAdd={() => {
                    clientNumber.current = Math.max(clientNumber.current, ...clientAccounts.map(a => a.id)) + 1;
                    const next = createClientPaymentAccount(clientNumber.current);
                    setClientAccounts(accounts => [...accounts, next]);
                    setActiveClientId(next.id);
                  }}
                  onRemove={id => {
                    const accounts = clientAccounts.filter(a => a.id !== id || a.payment);
                    if (!accounts.some(a => !a.payment)) accounts.push(createClientPaymentAccount(Math.max(id, ...accounts.map(a => a.id)) + 1));
                    setClientAccounts(accounts);
                    setActiveClientId((accounts.find(a => !a.payment) ?? accounts[0]).id);
                  }}
                  onPrint={id => void handlePrintPayment(id)}>
                  {hasAmbiguousPayments && <Alert type="warning" showIcon title="Hay pagos anteriores sin detalle de platos. Revisa la cuenta antes de dividirla." />}
                  {splitSelector}
                  <Divider style={{ margin: '8px 0' }} />
                  <div key={activeClientId}>{paymentForm}</div>
                </ClientPaymentTabs>
              ),
            },
          ]}
        />}
        </div>

      </Modal>

      {/* Observation modal */}
      <Modal
        title="Observación del ítem"
        open={!!obsModal}
        onOk={() => {
          if (obsModal) {
            setCart(prev => prev.map((l, i) => i === obsModal.idx ? { ...l, notes: obsModal.obs || undefined } : l));
            setObsModal(null);
          }
        }}
        onCancel={() => setObsModal(null)}
        okText="Guardar"
        cancelText="Cancelar"
        width={320}
      >
        <Input.TextArea
          rows={3}
          placeholder="Ej: sin cebolla, bien cocido..."
          value={obsModal?.obs}
          onChange={e => obsModal && setObsModal({ ...obsModal, obs: e.target.value })}
        />
      </Modal>

      <Modal
        title={editingItemObs ? `Observacion: ${editingItemObs.itemName}` : 'Observacion del item'}
        open={!!editingItemObs}
        onOk={handleUpdateItemObservation}
        confirmLoading={savingItemObs}
        onCancel={() => setEditingItemObs(null)}
        okText="Guardar"
        cancelText="Cancelar"
        width={360}
      >
        <Input.TextArea
          rows={3}
          placeholder="Ej: salsa aparte, sin cebolla..."
          value={editingItemObs?.obs}
          onChange={e => editingItemObs && setEditingItemObs({ ...editingItemObs, obs: e.target.value })}
        />
        <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
          Solo se puede editar mientras el plato siga pendiente.
        </Text>
      </Modal>

      <AdminOrderItemCorrectionModal target={correction} isDraft={order.status === 'Draft'} onClose={() => setCorrection(null)}
        onCorrected={updated => {
          setOrder(updated);
          void loadAll();
          onTableUpdated();
          if (updated.status === 'Cancelled') onClose();
        }} />
      <Modal
        title={modifierTarget?.name}
        open={!!modifierTarget}
        onOk={confirmModifiers}
        onCancel={() => {
          setModifierTarget(null);
          setModifierBaseLine(null);
          setPendingModifiers({});
          setModifierError(false);
        }}
        okText="Agregar al pedido"
        cancelText="Cancelar"
        width={560}
        style={{ top: 24 }}
        styles={{ body: { maxHeight: 'calc(100dvh - 160px)', overflowY: 'auto' } }}
        okButtonProps={{ size: 'large' }}
        cancelButtonProps={{ size: 'large' }}
      >
        {modifierTarget && (
          <div style={{ paddingTop: 4 }}>
            {modifierError && (
              <Alert
                type="error"
                showIcon
                title="Revisa las opciones requeridas"
                style={{ marginBottom: 12 }}
              />
            )}
            {modifierTarget.modifierGroups.map(group => {
              const selectedCount = group.options.reduce((sum, option) => sum + (pendingModifiers[option.id] ?? 0), 0);
              const min = group.isRequired && group.minSelections === 0 ? 1 : group.minSelections;
              const groupInvalid = modifierError && (selectedCount < min || selectedCount > group.maxSelections);
              return (
                <div key={group.id} style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <Text strong style={{ fontSize: 13 }}>{group.name}</Text>
                    <Tag color={groupInvalid ? 'red' : 'default'} style={{ fontSize: 11 }}>
                      {selectedCount}/{group.maxSelections}
                    </Tag>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 6 }}>
                    {group.options.map(option => {
                      const qty = pendingModifiers[option.id] ?? 0;
                      const selected = qty > 0;
                      const stockLimit = option.isTracked ? Math.floor(option.availableQuantity ?? 0) : null;
                      const outOfStock = stockLimit !== null && stockLimit <= 0;
                      const reachedOptionStock = stockLimit !== null && qty >= stockLimit;
                      const disabledAdd = selectedCount >= group.maxSelections
                        || (!group.allowDuplicates && qty >= 1)
                        || reachedOptionStock;
                      return (
                        <div
                          key={option.id}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'minmax(0, 1fr) auto',
                            alignItems: 'center',
                            gap: 10,
                            minHeight: 60,
                            padding: '6px 10px',
                            borderRadius: 6,
                            border: `1px solid ${selected ? '#1677ff' : groupInvalid || outOfStock ? '#ff4d4f' : '#d9d9d9'}`,
                            background: outOfStock ? '#fff1f0' : selected ? '#e6f4ff' : '#fff',
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <Text style={{ fontSize: 13, display: 'block' }}>{option.name}</Text>
                            {(option.isTracked || option.priceDelta !== 0) && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 11 }}>
                                {option.isTracked && (
                                  <Text type={outOfStock ? 'danger' : 'secondary'} style={{ fontSize: 11 }}>
                                    {outOfStock ? 'Sin stock' : `Disp. ${stockLimit}`}
                                  </Text>
                                )}
                                {option.priceDelta !== 0 && (
                                  <Text type="secondary" style={{ fontSize: 11 }}>+${option.priceDelta.toFixed(2)}</Text>
                                )}
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Button
                              size="small"
                              icon={<MinusOutlined />}
                              disabled={qty <= 0}
                              onClick={() => setPendingModifiers(prev => ({ ...prev, [option.id]: Math.max(0, qty - 1) }))}
                            />
                            <Text style={{ width: 22, textAlign: 'center' }}>{qty}</Text>
                            <Button
                              size="small"
                              icon={<PlusOutlined />}
                              disabled={disabledAdd}
                              onClick={() => {
                                setPendingModifiers(prev => ({ ...prev, [option.id]: qty + 1 }));
                                setModifierError(false);
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
