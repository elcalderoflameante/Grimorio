import { useEffect, useMemo, useRef, useState } from 'react';
import { App as AntApp, Button, Card, Col, Divider, Empty, InputNumber, Modal,
  Row, Space, Spin, Tag, Typography, Input, Badge, Alert, Tooltip, Select, Popconfirm } from 'antd';
import { ArrowLeftOutlined, CheckOutlined,
  DeleteOutlined, MinusOutlined, PlusOutlined, SendOutlined, QuestionCircleOutlined, StopOutlined } from '@ant-design/icons';
import { menuApi, posApi } from '../../services/api';
import type {
  MenuCategoryDto, CreateOrderItemDto, MenuItemDto,
  OrderDto, RestaurantTableDto, OrderType,
  CreateModifierSelectionDto, MenuItemAvailabilityDto, PromotionDto, TaxRateDto
} from '../../types';
import { formatError } from '../../utils/errorHandler';
import { menuItemName } from '../../utils/menuItemName';
import { getGroupedPromotionDiscounts } from '../../utils/orderPaymentPricing';
import ChangeOrderTableButton from './ChangeOrderTableButton';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';

const { Title, Text } = Typography;
const PROMOTIONS_CATEGORY_ID = '__promotions__';

const getMissingIngredientNames = (availability?: MenuItemAvailabilityDto) => {
  const names = availability?.components
    .filter(component => !component.allowNegativeStock && component.availableServings < 1)
    .map(component => component.articleName) ?? [];

  if (names.length > 0) return [...new Set(names)];
  return availability?.limitingArticleName ? [availability.limitingArticleName] : [];
};

interface Props {
  table?: RestaurantTableDto;
  orderType: OrderType;
  existingOrder?: OrderDto;
  directSale?: boolean;
  canSave?: boolean;
  onClose: () => void;
  onConfirm: (order: OrderDto) => void;
  onTableChanged?: (table: RestaurantTableDto) => void;
}

interface OrderLine {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  notes?: string;
  promotionId?: string;
  modifierSelections?: CreateModifierSelectionDto[];
  modifierUnitPriceDelta?: number;
}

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

export default function TakeOrder({ table, orderType, existingOrder, directSale = false, canSave = true, onClose, onConfirm, onTableChanged }: Props) {
  const { message } = AntApp.useApp();
  const { hasPermission } = useAuth();
  const operationInFlight = useRef(false);
  const canCancelDraft = !directSale && existingOrder?.status === 'Draft' && !existingOrder.paidAt
    && hasPermission(PERMISSIONS.pos.ordersCancel);

  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [items, setItems] = useState<MenuItemDto[]>([]);
  const [availability, setAvailability] = useState<MenuItemAvailabilityDto[]>([]);
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [selectedPromotionId, setSelectedPromotionId] = useState<string | null>(null);
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clientName, setClientName] = useState('');
  const [address, setAddress] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [deliveryRates, setDeliveryRates] = useState<TaxRateDto[]>([]);
  const [deliveryTaxRateId, setDeliveryTaxRateId] = useState<string>();
  const [notes, setNotes] = useState('');
  const [obsModal, setObsModal] = useState<{ idx: number; obs: string } | null>(null);

  // Variable ingredient choice modal
  // recipeIngredientId → chosenArticleId (no defaults — must actively choose)
  const [modifierTarget, setModifierTarget] = useState<MenuItemDto | null>(null);
  const [modifierBaseLine, setModifierBaseLine] = useState<OrderLine | null>(null);
  const [pendingModifiers, setPendingModifiers] = useState<Record<string, number>>({});
  const [modifierError, setModifierError] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const [cats, its, promos, taxes] = await Promise.all([
          menuApi.getCategories(),
          menuApi.getItems({ activeOnly: true, availableOnly: true, lightweight: true }),
          posApi.getPromotions(),
          orderType === 'Delivery' && !existingOrder ? posApi.getDeliveryTaxRates() : Promise.resolve({ data: [] as TaxRateDto[] }),
        ]);
        const taxableRates = taxes.data.filter(t => t.percentage > 0 && ['2', '4', '8', '10'].includes(t.sriCode));
        setDeliveryRates(taxableRates);
        setDeliveryTaxRateId(taxableRates.find(t => t.isDefault)?.id);
        const stock = await menuApi.getAvailability({ activeOnly: true, availableOnly: true });
        let menuItems = its.data;
        if (existingOrder) {
          const itemIdsWithChoices = [...new Set(existingOrder.items
            .filter(i => i.modifierSelections?.length > 0)
            .map(i => i.menuItemId))];
          if (itemIdsWithChoices.length > 0) {
            const details = await Promise.all(itemIdsWithChoices.map(id => menuApi.getItem(id).then(r => r.data)));
            const detailsById = new Map(details.map(item => [item.id, item]));
            menuItems = menuItems.map(item => detailsById.get(item.id) ?? item);
          }
        }

        setCategories(cats.data);
        setItems(menuItems);
        setAvailability(stock.data);
        setPromotions(promos.data);
        if (cats.data.length > 0) setActiveCategory(cats.data[0].id);

        if (existingOrder) {
          const linesFromOrder = existingOrder.items.filter(i => i.status !== 'Cancelled').map(i => ({
            menuItemId: i.menuItemId,
            name: i.itemName,
            price: i.unitPrice,
            quantity: i.quantity,
            notes: i.notes,
            promotionId: i.promotionId,
            modifierUnitPriceDelta: i.modifierSelections?.reduce((sum, s) => sum + s.unitPriceDelta * s.quantity, 0) ?? 0,
            modifierSelections: i.modifierSelections?.map(s => ({
              modifierOptionId: s.modifierOptionId,
              quantity: s.quantity,
            })),
          }));
          setLines(linesFromOrder);
        }
      } catch (e) { message.error(formatError(e)); }
      finally { setLoading(false); }
    };
    loadData();
  }, [existingOrder, orderType]);

  const itemsById = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const availabilityByItemId = useMemo(
    () => new Map(availability.map(item => [item.menuItemId, item])),
    [availability]
  );
  const filteredItems = useMemo(
    () => {
      if (activeCategory === PROMOTIONS_CATEGORY_ID && selectedPromotionId) {
        const promotion = promotions.find(p => p.id === selectedPromotionId);
        if (!promotion) return [];
        return items.filter(item =>
          promotion.menuItemIds.includes(item.id) ||
          promotion.menuCategoryIds.includes(item.menuCategoryId));
      }
      return items.filter(i =>
        i.menuCategoryId === activeCategory && i.saleVisibility !== 'PromotionsOnly');
    },
    [activeCategory, items, promotions, selectedPromotionId]
  );

  const promotionsByItemId = useMemo(() => {
    const map = new Map<string, PromotionDto[]>();
    for (const item of items) {
      const itemPromotions = promotions.filter(promotion =>
        promotion.isActive &&
        promotion.isCurrentlyActive &&
        (promotion.menuItemIds.includes(item.id) ||
          promotion.menuCategoryIds.includes(item.menuCategoryId)));
      if (itemPromotions.length > 0) map.set(item.id, itemPromotions);
    }
    return map;
  }, [items, promotions]);

  const lineDiscounts = useMemo(() => getGroupedPromotionDiscounts(
    lines.map(l => ({ ...l, unitPrice: l.price })), promotions.filter(p => p.isCurrentlyActive)), [lines, promotions]);
  const calculateLineDiscount = (line: OrderLine) => lineDiscounts[lines.indexOf(line)] ?? 0;

  const getLineCapacity = (line: OrderLine): number | null => {
    const itemAvailability = availabilityByItemId.get(line.menuItemId);
    const capacities: number[] = [];
    if (itemAvailability?.isTracked) capacities.push(itemAvailability.availableQuantity ?? 0);

    const item = itemsById.get(line.menuItemId);
    for (const selection of line.modifierSelections ?? []) {
      const option = item?.modifierGroups?.flatMap(group => group.options).find(o => o.id === selection.modifierOptionId);
      if (!option?.isTracked) continue;
      const available = option.availableQuantity ?? 0;
      capacities.push(selection.quantity > 0 ? Math.floor(available / selection.quantity) : 0);
    }

    return capacities.length > 0 ? Math.min(...capacities) : null;
  };

  const getLineSelectionKey = (line: OrderLine) => {
    const modifiersKey = [...(line.modifierSelections ?? [])]
      .sort((a, b) => a.modifierOptionId.localeCompare(b.modifierOptionId))
      .map(selection => `${selection.modifierOptionId}:${selection.quantity}`)
      .join('|');
    return `${line.menuItemId}:${modifiersKey}`;
  };

  const getRemainingLineCapacity = (line: OrderLine, idx?: number): number | null => {
    const capacity = getLineCapacity(line);
    if (capacity === null) return null;

    const key = getLineSelectionKey(line);
    const usedByOtherLines = lines.reduce((sum, current, currentIdx) => {
      if (idx !== undefined && currentIdx === idx) return sum;
      return getLineSelectionKey(current) === key ? sum + current.quantity : sum;
    }, 0);

    return Math.max(0, capacity - usedByOtherLines);
  };

  const formatStock = (quantity?: number | null) => {
  if (quantity === null || quantity === undefined) return 'Sin limite por stock';
    return `Disponible: ${Math.max(0, Math.floor(quantity))}`;
  };

  const ensureItemDetail = async (item: MenuItemDto) => {
    if (!item.hasModifiers || item.modifierGroups?.length > 0) return item;
    const detail = (await menuApi.getItem(item.id)).data;
    setItems(prev => prev.map(current => current.id === detail.id ? detail : current));
    return detail;
  };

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
    const days = promotion.daysOfWeekMask === 0 ? 'Todos los días' : 'Días configurados';
    const hours = promotion.startsAt && promotion.endsAt
      ? `${promotion.startsAt.slice(0, 5)} - ${promotion.endsAt.slice(0, 5)}`
      : 'Todo el día';
    return `${days} · ${hours}`;
  };

  const addItem = async (item: MenuItemDto, promotionId?: string) => {
    const itemDetail = await ensureItemDetail(item);
    const itemAvailability = availabilityByItemId.get(itemDetail.id);
    const currentQty = lines
      .filter(l => l.menuItemId === itemDetail.id && !l.modifierSelections?.length)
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

    if (itemDetail.modifierGroups && itemDetail.modifierGroups.length > 0) {
      setModifierBaseLine({ menuItemId: itemDetail.id, name: menuItemName(itemDetail.name, itemDetail.generalName), price: itemDetail.price, quantity: 1, promotionId });
      setPendingModifiers({});
      setModifierError(false);
      setModifierTarget(itemDetail);
      return;
    }
    if (itemAvailability?.isTracked && itemAvailability.availableQuantity !== null && itemAvailability.availableQuantity !== undefined && currentQty >= itemAvailability.availableQuantity) {
      message.warning(`Solo hay ${Math.floor(itemAvailability.availableQuantity)} disponible(s) de ${itemDetail.name}`);
      return;
    }
    setLines(prev => {
      const existingWithPromotion = prev.findIndex(l => l.menuItemId === itemDetail.id && !l.modifierSelections?.length && l.promotionId === promotionId);
      if (existingWithPromotion >= 0) {
        return prev.map((l, i) => i === existingWithPromotion ? { ...l, quantity: l.quantity + 1 } : l);
      }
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

    setLines(prev => [...prev, {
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

  const changeQuantity = (idx: number, quantity: number) => {
    if (quantity <= 0) {
      setLines(prev => prev.filter((_, i) => i !== idx));
    } else {
      const line = lines[idx];
      const capacity = line ? getRemainingLineCapacity(line, idx) : null;
      if (capacity !== null && quantity > capacity) {
        message.warning(`Solo hay ${Math.floor(capacity)} disponible(s) para esta selección`);
        return;
      }
      setLines(prev => prev.map((l, i) => i === idx ? { ...l, quantity } : l));
    }
  };

  const removeLine = (idx: number) => setLines(prev => prev.filter((_, i) => i !== idx));

  const subtotal = useMemo(
    () => lines.reduce((sum, l) => sum + l.price * l.quantity, 0),
    [lines]
  );
  const discountTotal = useMemo(
    () => lines.reduce((sum, l) => sum + calculateLineDiscount(l), 0),
    [lines, promotionsByItemId]
  );
  const total = Math.max(0, subtotal - discountTotal) + (orderType === 'Delivery' ? existingOrder?.deliveryFee ?? deliveryFee : 0);

  // El precio en menú ya incluye IVA — extraemos la base y el impuesto
  const fiscal = useMemo(() => {
    const result = lines.reduce((acc, l) => {
    const menuItem = itemsById.get(l.menuItemId);
    const sriCode = menuItem?.taxRateSriCode;
    const taxPct = menuItem?.taxRatePercentage;
    const gross = l.price * l.quantity;
    const net = Math.max(0, gross - calculateLineDiscount(l));
    if (sriCode && ['2', '4', '8', '10'].includes(sriCode) && taxPct) {
      const base = Math.round(net / (1 + taxPct / 100) * 100) / 100;
      const iva = Math.round((net - base) * 100) / 100;
      acc.base15 += base;
      acc.iva15 += iva;
    } else if (sriCode === '0') {
      acc.base0 += net;
    } else {
      acc.baseExempt += net;
    }
    return acc;
    }, { base15: 0, base0: 0, baseExempt: 0, iva15: 0 });
    if (orderType === 'Delivery') {
      const fee = existingOrder?.deliveryFee ?? deliveryFee;
      const percentage = existingOrder?.deliveryTaxPercentage
        ?? deliveryRates.find(t => t.id === deliveryTaxRateId)?.percentage ?? 0;
      const base = Math.round(fee / (1 + percentage / 100) * 100) / 100;
      result.base15 += base;
      result.iva15 += fee - base;
    }
    return result;
  }, [itemsById, lines, promotionsByItemId, orderType, existingOrder, deliveryFee, deliveryRates, deliveryTaxRateId]);

  const handleSave = async (confirm: boolean) => {
    if (operationInFlight.current) return;
    if (!canSave) { message.warning('Debes abrir la caja antes de guardar o enviar pedidos'); return; }
    if (lines.length === 0) { message.warning('Agrega al menos un ítem'); return; }
    const unavailableLine = lines.find(line => {
      const capacity = getLineCapacity(line);
      if (capacity === null) return false;
      const totalSameSelection = lines
        .filter(current => getLineSelectionKey(current) === getLineSelectionKey(line))
        .reduce((sum, current) => sum + current.quantity, 0);
      return totalSameSelection > capacity;
    });
    if (unavailableLine) {
      message.warning(`${unavailableLine.name} supera el stock disponible`);
      return;
    }
    operationInFlight.current = true;
    setSaving(true);
    try {
      const itemsPayload: CreateOrderItemDto[] = lines.map(l => ({
        menuItemId: l.menuItemId,
        quantity: l.quantity,
        promotionId: l.promotionId,
        notes: l.notes,
        modifierSelections: l.modifierSelections,
      }));

      let order: OrderDto;
      if (directSale) {
        order = (await posApi.createDirectSale({
          type: 'Takeout',
          customerName: clientName || undefined,
          notes: notes || undefined,
          items: itemsPayload,
        })).data;
        message.success(`Venta #${order.number} lista para cobrar`);
        onConfirm(order);
        return;
      }

      if (existingOrder) {
        order = (await posApi.updateItems(existingOrder.id, itemsPayload)).data;
      } else {
        order = (await posApi.createOrder({
          type: orderType,
          tableId: table?.id,
          customerName: clientName || undefined,
          deliveryAddress: address || undefined,
          deliveryFee: orderType === 'Delivery' ? deliveryFee : 0,
          deliveryTaxRateId,
          notes: notes || undefined,
          items: itemsPayload,
        })).data;
      }

      if (confirm) {
        order = (await posApi.confirmOrder(order.id)).data;
        message.success(`Pedido #${order.number} enviado a preparar`);
        onConfirm(order);
      } else {
        message.success('Pedido guardado como borrador');
        onClose();
      }
    } catch (e) { message.error(formatError(e)); }
    finally { operationInFlight.current = false; setSaving(false); }
  };

  const handleCancelDraft = async () => {
    if (!canCancelDraft || !existingOrder || operationInFlight.current) return;
    operationInFlight.current = true;
    setSaving(true);
    try {
      await posApi.cancelOrder(existingOrder.id);
      message.success(`Borrador #${existingOrder.number} cancelado`);
      onClose();
    } catch (error) {
      message.error(formatError(error));
    } finally {
      operationInFlight.current = false;
      setSaving(false);
    }
  };

  if (loading) return <Spin style={{ display: 'block', margin: 40 }} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <Button icon={<ArrowLeftOutlined />} onClick={onClose} disabled={saving} />
        <div>
          <Title level={5} style={{ margin: 0 }}>
            {directSale ? 'Venta directa' : orderType === 'DineIn' && table ? `Mesa ${table.code}` : orderType === 'Takeout' ? 'Para llevar' : 'Delivery'}
          </Title>
          {(orderType === 'Takeout' || orderType === 'Delivery') && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {clientName || 'Sin nombre de cliente'}
            </Text>
          )}
        </div>
        {existingOrder && <ChangeOrderTableButton order={{ ...existingOrder, tableId: table?.id ?? existingOrder.tableId,
          tableCode: table?.code ?? existingOrder.tableCode }} disabled={saving}
          onChanged={(_, target) => onTableChanged?.(target)} />}
        <Tag color={directSale ? 'green' : orderType === 'DineIn' ? 'blue' : orderType === 'Takeout' ? 'orange' : 'purple'}>
          {directSale ? 'Mostrador' : orderType}
        </Tag>
        {canCancelDraft && <Popconfirm
          title={`Cancelar el borrador #${existingOrder.number}?`}
          description={table
            ? 'La mesa quedara disponible. Se descartaran los cambios sin guardar y no se descontara inventario.'
            : 'El pedido dejara de aparecer en pendientes. Se descartaran los cambios sin guardar y no se descontara inventario.'}
          okText="Si, cancelar" cancelText="Volver"
          okButtonProps={{ danger: true, loading: saving }}
          cancelButtonProps={{ disabled: saving }}
          onConfirm={handleCancelDraft}>
          <Button danger icon={<StopOutlined />} disabled={saving} aria-label="Cancelar borrador">
            Cancelar borrador
          </Button>
        </Popconfirm>}
      </div>

      {/* Cliente info for non-table orders */}
      {orderType === 'Delivery' && !existingOrder && (
        <Space wrap style={{ marginBottom: 12 }}>
          <Text>Domicilio (IVA incluido)</Text>
          <InputNumber aria-label="Domicilio (IVA incluido)" min={0} max={999999.99} precision={2}
            prefix="$" value={deliveryFee} onChange={value => setDeliveryFee(value ?? 0)} />
          {deliveryFee > 0 && <Select aria-label="IVA del domicilio" placeholder="IVA del domicilio" value={deliveryTaxRateId}
            onChange={setDeliveryTaxRateId} style={{ width: 170 }}
            options={deliveryRates.map(t => ({ value: t.id, label: t.name }))} />}
        </Space>
      )}
      {orderType !== 'DineIn' && (
        <Row gutter={8} style={{ marginBottom: 12 }}>
          <Col span={orderType === 'Delivery' ? 12 : 24}>
            <Input
              placeholder="Nombre del cliente"
              value={clientName}
              onChange={e => setClientName(e.target.value)}
              size="small"
            />
          </Col>
          {orderType === 'Delivery' && (
            <Col span={12}>
              <Input
                placeholder="Dirección de entrega"
                value={address}
                onChange={e => setAddress(e.target.value)}
                size="small"
              />
            </Col>
          )}
        </Row>
      )}

      <Row gutter={12} style={{ flex: 1, minHeight: 0 }}>
        {/* Menú selector */}
        <Col xs={24} md={14} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* Categorías */}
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

          {/* Items */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, overflowY: 'auto', maxHeight: 380 }}>
            {activeCategory === PROMOTIONS_CATEGORY_ID && !selectedPromotionId && activePromotions.map(promotion => (
              <Card
                key={promotion.id}
                hoverable={promotion.isCurrentlyActive}
                size="small"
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
                <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{promotion.name}</div>
                <Tag color={promotion.isCurrentlyActive ? 'magenta' : 'default'} style={{ fontSize: 10, marginTop: 5, marginInlineEnd: 0 }}>
                  {promotionValueLabel(promotion)}
                </Tag>
                <div style={{ fontSize: 11, color: '#666', marginTop: 5 }}>{promotionScheduleLabel(promotion)}</div>
                {!promotion.isCurrentlyActive && (
                  <div style={{ fontSize: 11, color: '#fa8c16', marginTop: 4 }}>No disponible ahora</div>
                )}
              </Card>
            ))}
            {activeCategory === PROMOTIONS_CATEGORY_ID && selectedPromotionId && (
              <Button size="small" onClick={() => setSelectedPromotionId(null)}>
                Ver promociones
              </Button>
            )}
            {filteredItems.length === 0 && activeCategory !== PROMOTIONS_CATEGORY_ID && (
              <Empty description="Sin ítems en esta categoría" style={{ width: '100%' }} image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
            {filteredItems.length === 0 && activeCategory === PROMOTIONS_CATEGORY_ID && selectedPromotionId && (
              <Empty description="Sin ítems para esta promoción" style={{ width: '100%' }} image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
            {filteredItems.map(item => {
              const inOrder = lines.filter(l => l.menuItemId === item.id);
              const totalQty = inOrder.reduce((s, l) => s + l.quantity, 0);
              const hasModifiers = item.hasModifiers || item.modifierGroups?.length > 0;
              const itemAvailability = availabilityByItemId.get(item.id);
              const isSoldOut = itemAvailability?.isTracked && !itemAvailability.isAvailable;
              const reachedLimit = itemAvailability?.isTracked
                && itemAvailability.availableQuantity !== null
                && itemAvailability.availableQuantity !== undefined
                && totalQty >= itemAvailability.availableQuantity;
              const missingIngredients = isSoldOut ? getMissingIngredientNames(itemAvailability) : [];
              const stockColor = isSoldOut ? 'red' : reachedLimit ? 'orange' : itemAvailability?.isTracked ? 'green' : 'default';
              return (
                <Card
                  key={item.id}
                  hoverable={!isSoldOut && !reachedLimit}
                  size="small"
                  onClick={() => { void addItem(item, selectedPromotion?.isCurrentlyActive ? selectedPromotion.id : undefined).catch(e => message.error(formatError(e))); }}
                  style={{
                    width: 130,
                    cursor: isSoldOut || reachedLimit ? 'not-allowed' : 'pointer',
                    borderColor: totalQty > 0 ? '#1677ff' : undefined,
                    background: totalQty > 0 ? '#e6f4ff' : undefined,
                    opacity: isSoldOut ? 0.55 : 1,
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
                  {totalQty > 0 && (
                    <Badge count={totalQty} style={{ background: '#1677ff', fontSize: 11 }} />
                  )}
                </Card>
              );
            })}
          </div>
        </Col>

        {/* Resumen pedido */}
        <Col xs={24} md={10}>
          <div style={{ background: '#fafafa', borderRadius: 8, padding: 12, height: '100%', display: 'flex', flexDirection: 'column' }}>
            <Text strong style={{ marginBottom: 8, display: 'block' }}>Pedido</Text>

            {lines.length === 0 ? (
              <Empty description="Sin ítems" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ flex: 1 }} />
            ) : (
              <div style={{ flex: 1, overflowY: 'auto' }}>
                {lines.map((line, idx) => {
                  const modifierLabel = modifiersLabel(line.modifierSelections, items, line.menuItemId);
                  const capacity = getRemainingLineCapacity(line, idx);
                  const linePromotions = promotionsByItemId.get(line.menuItemId) ?? [];
                  const lineDiscount = calculateLineDiscount(line);
                  const lineTotal = Math.max(0, line.price * line.quantity - lineDiscount);
                  return (
                    <div key={`${line.menuItemId}-${idx}`} style={{ padding: '6px 0', borderBottom: '1px solid #f0f0f0' }}>
                      <div style={{ width: '100%' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 13, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{line.name}</Text>
                          <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => removeLine(idx)} />
                        </div>
                        {modifierLabel && (
                          <Tag color="blue" style={{ fontSize: 11, marginTop: 2 }}>{modifierLabel}</Tag>
                        )}
                        {capacity !== null && (
                          <Tag color={line.quantity > capacity ? 'red' : 'green'} style={{ fontSize: 11, marginTop: 2 }}>
                            Stock: {Math.floor(capacity)}
                          </Tag>
                        )}
                        {linePromotions.length > 0 && (
                          <Select
                            size="small"
                            allowClear
                            placeholder="Promoción"
                            value={line.promotionId}
                            options={linePromotions.map(promo => ({
                              label: promo.name,
                              value: promo.id,
                            }))}
                            onChange={promotionId => setLines(prev => prev.map((current, currentIdx) =>
                              currentIdx === idx ? { ...current, promotionId } : current))}
                            style={{ width: '100%', marginTop: 4 }}
                          />
                        )}
                        {lineDiscount > 0 && (
                          <Tag color="magenta" style={{ fontSize: 11, marginTop: 4 }}>
                            Desc. ${lineDiscount.toFixed(2)}
                          </Tag>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                          <Button size="small" icon={<MinusOutlined />} onClick={() => changeQuantity(idx, line.quantity - 1)} />
                          <InputNumber
                            size="small"
                            min={1}
                            max={capacity ?? undefined}
                            value={line.quantity}
                            onChange={v => changeQuantity(idx, v ?? 1)}
                            style={{ width: 50 }}
                          />
                          <Button
                            size="small"
                            icon={<PlusOutlined />}
                            disabled={capacity !== null && line.quantity >= capacity}
                            onClick={() => changeQuantity(idx, line.quantity + 1)}
                          />
                          <Text type="secondary" style={{ fontSize: 12, marginLeft: 'auto' }}>
                            ${lineTotal.toFixed(2)}
                          </Text>
                        </div>
                        <Button
                          type="link"
                          size="small"
                          style={{ padding: 0, fontSize: 11 }}
                          onClick={() => setObsModal({ idx, obs: line.notes ?? '' })}
                        >
                          {line.notes ? `Obs: ${line.notes}` : '+ observación'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <Divider style={{ margin: '8px 0' }} />
            {fiscal.base15 > 0 && (
              <div style={{ marginBottom: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Text type="secondary" style={{ fontSize: 11 }}>Base gravada</Text>
                  <Text style={{ fontSize: 11 }}>${fiscal.base15.toFixed(2)}</Text>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Text type="secondary" style={{ fontSize: 11 }}>IVA incluido</Text>
                  <Text style={{ fontSize: 11, color: '#1677ff' }}>${fiscal.iva15.toFixed(2)}</Text>
                </div>
              </div>
            )}
            {fiscal.base0 > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <Text type="secondary" style={{ fontSize: 11 }}>Base 0%</Text>
                <Text style={{ fontSize: 11 }}>${fiscal.base0.toFixed(2)}</Text>
              </div>
            )}
            {fiscal.baseExempt > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <Text type="secondary" style={{ fontSize: 11 }}>Base exenta</Text>
                <Text style={{ fontSize: 11 }}>${fiscal.baseExempt.toFixed(2)}</Text>
              </div>
            )}
            {discountTotal > 0 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, borderTop: '1px solid #f0f0f0', paddingTop: 4 }}>
                  <Text type="secondary" style={{ fontSize: 11 }}>Subtotal</Text>
                  <Text style={{ fontSize: 11 }}>${subtotal.toFixed(2)}</Text>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text type="secondary" style={{ fontSize: 11 }}>Descuentos</Text>
                  <Text style={{ fontSize: 11, color: '#c41d7f' }}>-${discountTotal.toFixed(2)}</Text>
                </div>
              </>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderTop: discountTotal > 0 ? undefined : '1px solid #f0f0f0', paddingTop: 4 }}>
              <Text strong>Total (IVA incluido)</Text>
              <Text strong style={{ fontSize: 16 }}>${total.toFixed(2)}</Text>
            </div>

            <Input.TextArea
              placeholder="Observaciones del pedido..."
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              style={{ marginBottom: 8, fontSize: 12 }}
            />

            <Space orientation="vertical" style={{ width: '100%' }} size={6}>
              <Button type="primary" icon={<SendOutlined />} block loading={saving} disabled={!canSave || lines.length === 0} onClick={() => handleSave(true)}>
                {directSale ? 'Crear venta' : 'Enviar a preparar'}
              </Button>
              {!directSale && (
                <Button icon={<CheckOutlined />} block loading={saving} disabled={!canSave || lines.length === 0} onClick={() => handleSave(false)}>
                  Guardar borrador
                </Button>
              )}
            </Space>
          </div>
        </Col>
      </Row>

      {/* Modal observación del ítem */}
      <Modal
        title="Observación del ítem"
        open={!!obsModal}
        onOk={() => {
          if (obsModal) {
            setLines(prev => prev.map((l, i) => i === obsModal.idx ? { ...l, notes: obsModal.obs || undefined } : l));
            setObsModal(null);
          }
        }}
        onCancel={() => setObsModal(null)}
        okText="Guardar"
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
