import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  App as AntApp,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tabs,
  Tooltip,
  Typography,
  Grid,
  Descriptions,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  FilePdfOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { inventoryApi } from '../../services/api';
import type {
  InventoryArticleDto,
  MeasurementUnitDto,
  ProductionOrderDto,
  ProductionRecipeDto,
  UnitConversionDto,
  WarehouseDto,
} from '../../types';
import { formatError } from '../../utils/errorHandler';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { branchDateRangeToUtcIso, formatBranchDateTime } from '../../utils/branchTimeZone';
import { formatInventoryQuantity } from '../../utils/inventoryPresentation';
import './InventoryTables.css';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

type RecipeFormValues = {
  outputArticleId: string;
  outputQuantity: number;
  outputUnitId: string;
  notes?: string;
  isActive: boolean;
  accessLevel: 'General' | 'Restricted';
  ingredients: Array<{
    articleId: string;
    quantity: number;
    unitId: string;
    notes?: string;
  }>;
  preparationSteps: Array<{
    stepNumber: number;
    instructions: string;
    estimatedMinutes?: number;
    temperature?: string;
  }>;
};

type ProductionFormValues = {
  productionRecipeId: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  outputQuantity: number;
  outputUnitId: string;
  notes?: string;
};

export default function Production() {
  const screens = Grid.useBreakpoint();
  const { message } = AntApp.useApp();
  const { hasPermission, userRoles } = useAuth();
  const [recipes, setRecipes] = useState<ProductionRecipeDto[]>([]);
  const [orders, setOrders] = useState<ProductionOrderDto[]>([]);
  const [articles, setArticles] = useState<InventoryArticleDto[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseDto[]>([]);
  const [units, setUnits] = useState<MeasurementUnitDto[]>([]);
  const [conversions, setConversions] = useState<UnitConversionDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [producing, setProducing] = useState(false);
  const [recipeModal, setRecipeModal] = useState(false);
  const [productionModal, setProductionModal] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<ProductionRecipeDto | null>(null);
  const [filterArticle, setFilterArticle] = useState<string | undefined>();
  const [filterWarehouse, setFilterWarehouse] = useState<string | undefined>();
  const [filterRange, setFilterRange] = useState<[string, string] | undefined>();
  const [recipeForm] = Form.useForm<RecipeFormValues>();
  const [productionForm] = Form.useForm<ProductionFormValues>();
  const selectedOutputArticleId = Form.useWatch('outputArticleId', recipeForm);
  const selectedProductionRecipeId = Form.useWatch('productionRecipeId', productionForm);
  const sourceWarehouseId = Form.useWatch('sourceWarehouseId', productionForm);
  const destinationWarehouseId = Form.useWatch('destinationWarehouseId', productionForm);
  const productionQuantity = Form.useWatch('outputQuantity', productionForm);
  const productionUnitId = Form.useWatch('outputUnitId', productionForm);
  const canCreate = hasPermission(PERMISSIONS.inventory.productionCreate) || hasPermission(PERMISSIONS.inventory.movementsCreate);
  const canManageRecipes = userRoles.includes('Administrador') && hasPermission(PERMISSIONS.inventory.productionRecipesManage);

  const elaboratedProducts = useMemo(
    () => articles.filter(a => a.type === 'ElaboratedProduct' && a.isActive),
    [articles]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [recipeRes, orderRes, optionsRes] = await Promise.all([
        inventoryApi.getProductionRecipes(canManageRecipes ? undefined : true),
        inventoryApi.getProductionOrders({
          outputArticleId: filterArticle,
          warehouseId: filterWarehouse,
          from: filterRange?.[0],
          to: filterRange?.[1],
          pageSize: 100,
        }),
        inventoryApi.getProductionOptions(),
      ]);
      setRecipes(recipeRes.data);
      setOrders(orderRes.data);
      setArticles(optionsRes.data.articles);
      setWarehouses(optionsRes.data.warehouses);
      setUnits(optionsRes.data.units);
      setConversions(optionsRes.data.conversions);
    } catch (e) {
      message.error(formatError(e));
    } finally {
      setLoading(false);
    }
  }, [canManageRecipes, filterArticle, filterRange, filterWarehouse, message]);

  useEffect(() => { load(); }, [load]);

  const compatibleUnitIds = (articleId?: string) => {
    if (!articleId) return new Set<string>();
    const article = articles.find(a => a.id === articleId);
    if (!article) return new Set<string>();

    const ids = new Set<string>([article.baseUnitId]);
    for (const conversion of conversions) {
      if (conversion.originUnitId === article.baseUnitId) ids.add(conversion.destinationUnitId);
      if (conversion.destinationUnitId === article.baseUnitId) ids.add(conversion.originUnitId);
    }
    return ids;
  };

  const unitOptionsFor = (articleId?: string) => {
    const ids = compatibleUnitIds(articleId);
    return units
      .filter(u => ids.has(u.id))
      .map(u => ({ label: `${u.name} (${u.symbol})`, value: u.id }));
  };

  const openRecipeModal = (recipe?: ProductionRecipeDto) => {
    setEditingRecipe(recipe ?? null);
    if (recipe) {
      recipeForm.setFieldsValue({
        outputArticleId: recipe.outputArticleId,
        outputQuantity: recipe.outputQuantity,
        outputUnitId: recipe.outputUnitId,
        notes: recipe.notes,
        isActive: recipe.isActive,
        accessLevel: recipe.accessLevel,
        ingredients: recipe.ingredients.map(i => ({
          articleId: i.articleId,
          quantity: i.quantity,
          unitId: i.unitId,
          notes: i.notes,
        })),
        preparationSteps: recipe.preparationSteps.map(step => ({
          stepNumber: step.stepNumber,
          instructions: step.instructions,
          estimatedMinutes: step.estimatedMinutes,
          temperature: step.temperature,
        })),
      });
    } else {
      recipeForm.setFieldsValue({
        outputQuantity: 1,
        isActive: true,
        accessLevel: 'Restricted',
        ingredients: [{} as RecipeFormValues['ingredients'][number]],
        preparationSteps: [],
      });
    }
    setRecipeModal(true);
  };

  const closeRecipeModal = () => {
    setRecipeModal(false);
    setEditingRecipe(null);
    recipeForm.resetFields();
  };

  const saveRecipe = async () => {
    const values = await recipeForm.validateFields();
    setSavingRecipe(true);
    try {
      await inventoryApi.upsertProductionRecipe({
        ...values,
        preparationSteps: (values.preparationSteps ?? []).map((step, index) => ({
          ...step,
          stepNumber: index + 1,
        })),
      });
      message.success('Receta de producción guardada');
      closeRecipeModal();
      load();
    } catch (e) {
      message.error(formatError(e));
    } finally {
      setSavingRecipe(false);
    }
  };

  const openProductionModal = (recipe?: ProductionRecipeDto) => {
    const selected = recipe ?? recipes.find(r => r.id === selectedProductionRecipeId);
    productionForm.setFieldsValue({
      productionRecipeId: selected?.id,
      outputQuantity: selected?.outputQuantity ?? 1,
      outputUnitId: selected?.outputUnitId,
    });
    setProductionModal(true);
  };

  const closeProductionModal = () => {
    setProductionModal(false);
    productionForm.resetFields();
  };

  const registerProduction = async () => {
    const values = await productionForm.validateFields();
    setProducing(true);
    try {
      await inventoryApi.registerProduction(values);
      message.success('Producción registrada');
      closeProductionModal();
      load();
    } catch (e) {
      message.error(formatError(e));
    } finally {
      setProducing(false);
    }
  };

  const handleRecipeOutputChange = (articleId: string) => {
    const article = articles.find(a => a.id === articleId);
    recipeForm.setFieldValue('outputUnitId', article?.baseUnitId);
  };

  const handleProductionRecipeChange = (recipeId: string) => {
    const recipe = recipes.find(r => r.id === recipeId);
    productionForm.setFieldsValue({
      outputQuantity: recipe?.outputQuantity,
      outputUnitId: recipe?.outputUnitId,
    });
  };

  const openOperationalSheet = async (recipe: ProductionRecipeDto) => {
    try {
      const response = await inventoryApi.getProductionRecipeOperationalSheetPdf(recipe.id);
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      message.error(formatError(e));
    }
  };

  const selectedProductionRecipe = recipes.find(r => r.id === selectedProductionRecipeId);

  return (
    <div>
      <div className="inventory-toolbar">
        <Title level={5} style={{ margin: 0 }}>Producción</Title>
        <Space wrap>
          <Tooltip title="Actualizar produccion"><Button aria-label="Actualizar produccion" icon={<ReloadOutlined />} onClick={load} loading={loading} /></Tooltip>
          {canManageRecipes && (
            <>
              <Button icon={<ToolOutlined />} onClick={() => openRecipeModal()}>
                Nueva receta
              </Button>
            </>
          )}
        </Space>
      </div>

      <Table
        className="inventory-table" tableLayout="fixed" scroll={screens.lg ? { x: 860 } : undefined}
        dataSource={recipes}
        rowKey="id"
        loading={loading}
        size="small"
        pagination={false}
        style={{ marginBottom: 20 }}
        columns={[
          { title: 'Producto elaborado', key: 'outputArticleName', render: (_: unknown, recipe: ProductionRecipeDto) => <div><strong>{recipe.outputArticleName}</strong>
            {!screens.lg && <><span className="inventory-detail">Rinde: {formatInventoryQuantity(recipe.outputQuantity, recipe.outputUnitSymbol)}</span>
              <Tag>{recipe.accessLevel === 'Restricted' ? 'Restringida' : 'General'}</Tag><Tag>{recipe.isActive ? 'Activa' : 'Inactiva'}</Tag></>}</div> },
          {
            title: 'Rinde',
            key: 'yield',
            render: (_: unknown, r: ProductionRecipeDto) => formatInventoryQuantity(r.outputQuantity, r.outputUnitSymbol),
            width: 112, responsive: ['lg'],
          },
          {
            title: 'Insumos',
            key: 'ingredients',
            render: (_: unknown, r: ProductionRecipeDto) => r.ingredients.length,
            width: 90, responsive: ['lg'],
          },
          {
            title: 'Pasos',
            key: 'steps',
            render: (_: unknown, r: ProductionRecipeDto) => r.preparationSteps.length,
            width: 80, responsive: ['lg'],
          },
          {
            title: 'Acceso',
            key: 'accessLevel',
            render: (_: unknown, r: ProductionRecipeDto) => (
              <Tag color={r.accessLevel === 'Restricted' ? 'red' : 'green'}>
                {r.accessLevel === 'Restricted' ? 'Restringida' : 'General'}
              </Tag>
            ),
            width: 110, responsive: ['lg'],
          },
          {
            title: 'Estado',
            key: 'status',
            render: (_: unknown, r: ProductionRecipeDto) => <Tag color={r.isActive ? 'green' : 'default'}>{r.isActive ? 'Activa' : 'Inactiva'}</Tag>,
            width: 100, responsive: ['lg'],
          },
          {
            title: 'Acciones',
            key: 'actions',
            width: 140, fixed: 'right',
            render: (_: unknown, r: ProductionRecipeDto) => (
              <div className="inventory-actions">
                <Tooltip title="Abrir ficha operativa">
                  <Button aria-label={`Ficha de ${r.outputArticleName}`} size="small" icon={<FilePdfOutlined />} onClick={() => openOperationalSheet(r)} />
                </Tooltip>
                {canManageRecipes && (
                  <Tooltip title="Editar receta"><Button aria-label={`Editar receta ${r.outputArticleName}`} size="small" icon={<ToolOutlined />} onClick={() => openRecipeModal(r)} /></Tooltip>
                )}
                {canCreate && (
                  <Tooltip title="Producir"><Button aria-label={`Producir ${r.outputArticleName}`} size="small" type="primary" icon={<PlayCircleOutlined />} onClick={() => openProductionModal(r)} /></Tooltip>
                )}
              </div>
            ),
          },
        ]}
        expandable={{
          expandedRowRender: r => (
            <Tabs
              size="small"
              items={[
                {
                  key: 'ingredients',
                  label: `Insumos (${r.ingredients.length})`,
                  children: (
                    <Table
                      className="inventory-table" tableLayout="fixed" scroll={{ x: 620 }}
                      dataSource={r.ingredients}
                      rowKey="id"
                      size="small"
                      pagination={false}
                      columns={[
                        { title: 'Insumo', dataIndex: 'articleName', key: 'articleName' },
                        {
                          title: 'Cantidad',
                          key: 'quantity',
                          render: (_: unknown, i) => `${i.quantity} ${i.unitSymbol}`,
                          width: 140,
                        },
                        { title: 'Observación', dataIndex: 'notes', key: 'notes' },
                      ]}
                    />
                  ),
                },
                {
                  key: 'preparation',
                  label: `Preparación (${r.preparationSteps.length})`,
                  children: r.preparationSteps.length > 0 ? (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {r.preparationSteps.map(step => (
                        <div key={step.id} style={{ display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr) auto', gap: 12, alignItems: 'start' }}>
                          <Tag color="blue" style={{ margin: 0, textAlign: 'center' }}>Paso {step.stepNumber}</Tag>
                          <Text>{step.instructions}</Text>
                          <Space size={6} wrap>
                            {step.estimatedMinutes != null && <Tag>{step.estimatedMinutes} min</Tag>}
                            {step.temperature && <Tag>{step.temperature}</Tag>}
                          </Space>
                        </div>
                      ))}
                    </div>
                  ) : <Text type="secondary">Sin pasos de preparación registrados.</Text>,
                },
              ]}
            />
          ),
        }}
      />

      <div className="inventory-filters">
        <Select
          allowClear
          placeholder="Producto elaborado"
          style={{ width: 240 }}
          options={elaboratedProducts.map(a => ({ label: a.name, value: a.id }))}
          onChange={setFilterArticle}
          showSearch
          optionFilterProp="label"
        />
        <Select
          allowClear
          placeholder="Bodega"
          style={{ width: 180 }}
          options={warehouses.map(w => ({ label: w.name, value: w.id }))}
          onChange={setFilterWarehouse}
        />
        <RangePicker onChange={v => {
          const range = branchDateRangeToUtcIso(v ? [v[0], v[1]] : undefined);
          setFilterRange(range.from && range.to ? [range.from, range.to] : undefined);
        }} />
      </div>

      <Table
        className="inventory-table" tableLayout="fixed" scroll={screens.lg ? { x: 820 } : undefined}
        dataSource={orders}
        rowKey="id"
        loading={loading}
        size="small"
        pagination={{ defaultPageSize: 20 }}
        columns={[
          { title: 'Producto / registro', key: 'outputArticleName', render: (_: unknown, order: ProductionOrderDto) => <div><strong>{order.outputArticleName}</strong>
            <span className="inventory-detail">{order.number} · {formatBranchDateTime(order.producedAt)}</span>
            {!screens.lg && <><span className="inventory-detail">{order.sourceWarehouseName} → {order.destinationWarehouseName}</span><span className="inventory-detail">{formatInventoryQuantity(order.outputQuantity, order.outputUnitSymbol)}</span></>}</div> },
          { title: 'Bodegas', key: 'warehouses', width: 156, responsive: ['lg'], render: (_: unknown, order: ProductionOrderDto) => <div>{order.sourceWarehouseName}<span className="inventory-detail">Destino: {order.destinationWarehouseName}</span></div> },
          {
            title: 'Producido',
            key: 'output',
            render: (_: unknown, o: ProductionOrderDto) => formatInventoryQuantity(o.outputQuantity, o.outputUnitSymbol),
            width: 120, align: 'right', responsive: ['lg'],
          },
          {
            title: 'Costos',
            key: 'totalCost',
            render: (_: unknown, o: ProductionOrderDto) => <div>${o.totalCost.toFixed(2)}<span className="inventory-detail">${o.unitCost.toFixed(4)} / {o.outputBaseUnitSymbol}</span></div>,
            width: 136, align: 'right',
          },
        ]}
        expandable={{
          expandedRowRender: o => (
            <Table
              className="inventory-table" tableLayout="fixed" scroll={{ x: 600 }}
              dataSource={o.ingredients}
              rowKey="articleId"
              size="small"
              pagination={false}
              columns={[
                { title: 'Insumo', dataIndex: 'articleName', key: 'articleName' },
                { title: 'Cantidad', key: 'quantity', render: (_: unknown, i) => `${i.quantity} ${i.unitSymbol}` },
                { title: 'Base', key: 'base', render: (_: unknown, i) => `${i.baseQuantity} ${i.baseUnitSymbol}` },
                { title: 'Costo unit.', key: 'unitCost', render: (_: unknown, i) => `$${i.unitCost.toFixed(4)}` },
                { title: 'Costo total', key: 'totalCost', render: (_: unknown, i) => `$${i.totalCost.toFixed(2)}` },
              ]}
            />
          ),
        }}
      />

      <Modal
        className="inventory-modal"
        title={editingRecipe ? 'Editar receta de producción' : 'Nueva receta de producción'}
        open={recipeModal}
        onOk={saveRecipe}
        onCancel={savingRecipe ? undefined : closeRecipeModal}
        confirmLoading={savingRecipe}
        maskClosable={!savingRecipe}
        closable={!savingRecipe}
        okText="Guardar"
        cancelText="Cancelar"
        width={900}
      >
        <Form form={recipeForm} layout="vertical" requiredMark={false}>
          <div className="inventory-recipe-grid">
            <Form.Item name="outputArticleId" label="Producto elaborado" rules={[{ required: true }]}>
              <Select
                options={elaboratedProducts.map(a => ({ label: `${a.name} (${a.baseUnitSymbol})`, value: a.id }))}
                showSearch
                optionFilterProp="label"
                onChange={handleRecipeOutputChange}
              />
            </Form.Item>
            <Form.Item name="outputQuantity" label="Rinde" rules={[{ required: true }]}>
              <InputNumber style={{ width: '100%' }} min={0.0001} step={0.01} />
            </Form.Item>
            <Form.Item name="outputUnitId" label="Unidad" rules={[{ required: true }]}>
              <Select options={unitOptionsFor(selectedOutputArticleId)} disabled={!selectedOutputArticleId} />
            </Form.Item>
            <Form.Item name="isActive" label="Activa" valuePropName="checked">
              <Switch />
            </Form.Item>
          </div>
          <div className="inventory-recipe-notes">
            <Form.Item name="accessLevel" label="Acceso" rules={[{ required: true }]}>
              <Select options={[
                { label: 'Todo el personal autorizado', value: 'General' },
                { label: 'Personal con permiso especial', value: 'Restricted' },
              ]} />
            </Form.Item>
            <Form.Item name="notes" label="Observación">
              <Input.TextArea rows={2} />
            </Form.Item>
          </div>

          <Tabs
            items={[
              {
                key: 'ingredients',
                label: 'Insumos',
                children: (
                  <Form.List name="ingredients">
                    {(fields, { add, remove }) => (
                      <div>
                        {fields.map(field => (
                          <div
                            key={field.key}
                            className="inventory-ingredient-grid"
                          >
                            <Form.Item name={[field.name, 'articleId']} rules={[{ required: true }]} style={{ marginBottom: 10 }}>
                              <Select
                                placeholder="Insumo"
                                options={articles
                                  .filter(a => a.isActive)
                                  .map(a => ({ label: `${a.name} (${a.baseUnitSymbol})`, value: a.id }))}
                                showSearch
                                optionFilterProp="label"
                                onChange={(articleId: string) => {
                                  const article = articles.find(a => a.id === articleId);
                                  recipeForm.setFieldValue(['ingredients', field.name, 'unitId'], article?.baseUnitId);
                                }}
                              />
                            </Form.Item>
                            <Form.Item name={[field.name, 'quantity']} rules={[{ required: true }]} style={{ marginBottom: 10 }}>
                              <InputNumber style={{ width: '100%' }} min={0.0001} step={0.01} placeholder="Cant." />
                            </Form.Item>
                            <Form.Item
                              noStyle
                              shouldUpdate={(prev, current) =>
                                prev.ingredients?.[field.name]?.articleId !== current.ingredients?.[field.name]?.articleId
                              }
                            >
                              {({ getFieldValue }) => {
                                const ingredientArticleId = getFieldValue(['ingredients', field.name, 'articleId']);
                                return (
                                  <Form.Item name={[field.name, 'unitId']} rules={[{ required: true }]} style={{ marginBottom: 10 }}>
                                    <Select
                                      options={unitOptionsFor(ingredientArticleId)}
                                      placeholder={ingredientArticleId ? 'Unidad' : 'Selecciona insumo'}
                                      disabled={!ingredientArticleId}
                                    />
                                  </Form.Item>
                                );
                              }}
                            </Form.Item>
                            <Form.Item name={[field.name, 'notes']} style={{ marginBottom: 10 }}>
                              <Input placeholder="Observación" />
                            </Form.Item>
                            <Tooltip title="Quitar insumo">
                              <Button aria-label={`Quitar insumo ${field.name + 1}`} danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                            </Tooltip>
                          </div>
                        ))}
                        <Button icon={<PlusOutlined />} onClick={() => add()}>
                          Agregar insumo
                        </Button>
                      </div>
                    )}
                  </Form.List>
                ),
              },
              {
                key: 'preparation',
                label: 'Preparación',
                children: (
                  <Form.List name="preparationSteps">
                    {(fields, { add, remove, move }) => (
                      <div style={{ display: 'grid', gap: 10 }}>
                        {fields.map((field, index) => (
                          <div key={field.key} style={{ border: '1px solid #f0f0f0', borderRadius: 8, padding: 12 }}>
                            <div className="inventory-step-grid">
                              <Tag color="blue" style={{ margin: 5, textAlign: 'center' }}>Paso {index + 1}</Tag>
                              <Form.Item
                                name={[field.name, 'instructions']}
                                rules={[{ required: true, whitespace: true, message: 'Ingresa las instrucciones' }]}
                                style={{ marginBottom: 0 }}
                              >
                                <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} placeholder="Qué debe hacerse" />
                              </Form.Item>
                              <Form.Item name={[field.name, 'estimatedMinutes']} style={{ marginBottom: 0 }}>
                                <InputNumber min={0} precision={0} addonAfter="min" placeholder="Tiempo" style={{ width: '100%' }} />
                              </Form.Item>
                              <Form.Item name={[field.name, 'temperature']} style={{ marginBottom: 0 }}>
                                <Input placeholder="Ej: 180 C" />
                              </Form.Item>
                              <Space size={2}>
                                <Tooltip title="Subir paso">
                                  <Button icon={<ArrowUpOutlined />} disabled={index === 0} onClick={() => move(index, index - 1)} />
                                </Tooltip>
                                <Tooltip title="Bajar paso">
                                  <Button icon={<ArrowDownOutlined />} disabled={index === fields.length - 1} onClick={() => move(index, index + 1)} />
                                </Tooltip>
                                <Tooltip title="Quitar paso">
                                  <Button danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                                </Tooltip>
                              </Space>
                            </div>
                          </div>
                        ))}
                        <Button icon={<PlusOutlined />} onClick={() => add({ stepNumber: fields.length + 1 })} style={{ justifySelf: 'start' }}>
                          Agregar paso
                        </Button>
                      </div>
                    )}
                  </Form.List>
                ),
              },
            ]}
          />
        </Form>
      </Modal>

      <Modal
        className="inventory-modal"
        title="Registrar producción"
        open={productionModal}
        onOk={registerProduction}
        onCancel={producing ? undefined : closeProductionModal}
        confirmLoading={producing}
        maskClosable={!producing}
        closable={!producing}
        okText="Producir"
        cancelText="Cancelar"
        width={720}
      >
        <Form form={productionForm} layout="vertical" requiredMark={false}>
          <Form.Item name="productionRecipeId" label="Receta" rules={[{ required: true }]}>
            <Select
              options={recipes.filter(r => r.isActive).map(r => ({ label: `${r.outputArticleName} (${r.outputQuantity} ${r.outputUnitSymbol})`, value: r.id }))}
              showSearch
              optionFilterProp="label"
              onChange={handleProductionRecipeChange}
            />
          </Form.Item>
          {selectedProductionRecipe && selectedProductionRecipe.preparationSteps.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <Text strong style={{ display: 'block', marginBottom: 8 }}>Preparación</Text>
              <div style={{ display: 'grid', gap: 8, maxHeight: 220, overflowY: 'auto', paddingRight: 4 }}>
                {selectedProductionRecipe.preparationSteps.map(step => (
                  <div key={step.id} style={{ display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr) auto', gap: 10, alignItems: 'start' }}>
                    <Tag color="blue" style={{ margin: 0, textAlign: 'center' }}>Paso {step.stepNumber}</Tag>
                    <Text>{step.instructions}</Text>
                    <Space size={4} wrap>
                      {step.estimatedMinutes != null && <Tag>{step.estimatedMinutes} min</Tag>}
                      {step.temperature && <Tag>{step.temperature}</Tag>}
                    </Space>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="inventory-production-bodegas">
            <Form.Item name="sourceWarehouseId" label="Bodega origen insumos" rules={[{ required: true }]}>
              <Select options={warehouses.map(w => ({ label: w.name, value: w.id }))} />
            </Form.Item>
            <Form.Item name="destinationWarehouseId" label="Bodega destino producto" rules={[{ required: true }]}>
              <Select options={warehouses.map(w => ({ label: w.name, value: w.id }))} />
            </Form.Item>
          </div>
          <div className="inventory-production-quantity">
            <Form.Item name="outputQuantity" label="Cantidad" rules={[{ required: true }]}>
              <InputNumber style={{ width: '100%' }} min={0.0001} step={0.01} />
            </Form.Item>
            <Form.Item name="outputUnitId" label="Unidad" rules={[{ required: true }]}>
              <Select options={unitOptionsFor(selectedProductionRecipe?.outputArticleId)} disabled={!selectedProductionRecipe} />
            </Form.Item>
            <Form.Item name="notes" label="Observación">
              <Input />
            </Form.Item>
          </div>
          <div className="inventory-production-summary" aria-label="Resumen de produccion"><Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
            { key: 'product', label: 'Producto', children: selectedProductionRecipe?.outputArticleName || '-' },
            { key: 'quantity', label: 'Cantidad', children: formatInventoryQuantity(productionQuantity, units.find(unit => unit.id === productionUnitId)?.symbol) },
            { key: 'source', label: 'Origen', children: warehouses.find(warehouse => warehouse.id === sourceWarehouseId)?.name || '-' },
            { key: 'destination', label: 'Destino', children: warehouses.find(warehouse => warehouse.id === destinationWarehouseId)?.name || '-' },
          ]} /></div>
        </Form>
      </Modal>
    </div>
  );
}
