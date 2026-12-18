import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';
import type { SaleTipDto, SaleTipReportDto, TipMethod } from '../types/saleTips';
import type {
  UserDto,
  UserEmployeeOptionDto,
  CreateUserDto,
  UpdateUserDto,
  RoleDto,
  CreateRoleDto,
  UpdateRoleDto,
  PermissionDto,
  CreatePermissionDto,
  UpdatePermissionDto,
  EmployeeDto,
  CreateEmployeeDto,
  UpdateEmployeeDto,
  PositionDto,
  CreatePositionDto,
  UpdatePositionDto,
  BranchDto,
  UpdateBranchDto,
  AuthResponse,
  PaginatedResult,
  WorkAreaDto,
  CreateWorkAreaDto,
  UpdateWorkAreaDto,
  WorkRoleDto,
  CreateWorkRoleDto,
  UpdateWorkRoleDto,
  EmployeeWorkRoleDto,
  AssignWorkRolesDto,
  EmployeeAvailabilityDto,
  CreateEmployeeAvailabilityDto,
  ScheduleConfigurationDto,
  CreateScheduleConfigurationDto,
  UpdateScheduleConfigurationDto,
  ShiftAssignmentDto,
  CreateShiftAssignmentDto,
  UpdateShiftAssignmentDto,
  ShiftTemplateDto,
  ShiftTemplateImpactDto,
  CreateShiftTemplateDto,
  UpdateShiftTemplateDto,
  ShiftGenerationResultDto,
  RestaurantTableDto,
  CreateRestaurantTableDto,
  UpdateRestaurantTableDto,
  TableServiceRequestDto,
  PublicTableInfoDto,
  PublicCreateTableServiceRequestDto,
  SetTableServiceRequestStatusDto,
  TableServiceRequestStatus,
  PublicTableMenuDto,
  PublicCreateDraftOrderDto,
  PublicDraftOrderResultDto,
  PublicRequestStatusDto,
  PublicActiveTableRequestDto,
  PayrollConfigurationDto,
  CreatePayrollConfigurationDto,
  EmployeePayrollSummaryDto,
  PayrollRoleDto,
  PayrollRoleFullDto,
  GeneratePayrollRolesResultDto,
  UpdatePayrollRoleStatusDto,
  PayrollAdvanceDto,
  CreatePayrollAdvanceDto,
  EmployeeConsumptionDto,
  CreateEmployeeConsumptionDto,
  PayrollAdjustmentDto,
  CreatePayrollAdjustmentDto,
  MeasurementUnitDto,
  CreateMeasurementUnitDto,
  UnitConversionDto,
  CreateUnitConversionDto,
  InventoryCategoryDto,
  CreateInventoryCategoryDto,
  InventoryArticleDto,
  CustomerSalesDto,
  ArticleMenuUsageDto,
  CreateInventoryArticleDto,
  UpdateInventoryArticleDto,
  WarehouseDto,
  CreateWarehouseDto,
  WarehouseStockDto,
  StockMovementDto,
  RegisterMovementDto,
  RegisterInitialInventoryDto,
  StockAlertDto,
  ProductionRecipeDto,
  UpsertProductionRecipeDto,
  ProductionOrderDto,
  RegisterProductionDto,
  ArticleType,
  MovementType,
  MenuCategoryDto,
  CreateMenuCategoryDto,
  MenuItemDto,
  MenuItemDetailDto,
  MenuItemAvailabilityDto,
  MenuItemProfitabilityDto,
  SubRecipeDto,
  UpsertSubRecipeDto,
  CreateMenuItemDto,
  UpdateMenuItemDto,
  RecipeIngredientDto,
  UpsertRecipeIngredientDto,
  MenuItemModifierGroupDto,
  UpsertMenuItemModifierGroupDto,
  MenuItemPreparationDto,
  UpsertMenuItemPreparationDto,
  WorkStationDto,
  CreateWorkStationDto,
  UpdateWorkStationDto,
  PromotionDto,
  UpsertPromotionDto,
  OrderDto,
  ActiveOrderSummaryDto,
  CreateOrderDto,
  OrderItemDto,
  CreateOrderItemDto,
  SupplierDto,
  CreateSupplierDto,
  UpdateSupplierDto,
  PurchaseDto,
  CreatePurchaseDto,
  UpdatePurchaseDto,
  PurchaseAttachmentDto,
  PurchaseInvoiceImportDto,
  CostCenterDto,
  UpsertCostCenterDto,
  ExpenseCategoryDto,
  UpsertExpenseCategoryDto,
  ExpenseDto,
  CreateExpenseDto,
  ExpenseReportDto,
  IncomeStatementDto,
  CostCenterProfitabilityReportDto,
  GenerateElectronicInvoiceDto,
} from '../types';
import { getDetailedError } from '../utils/errorHandler';
import type { CorrectPaymentMethodDto, PaymentMethodCorrectionDto } from '../types/paymentMethodCorrection';
import type { OrderPrebillDto } from '../types';
import type { SeparateCashSessionDto, CashSessionSeparationPreviewDto, CashSessionSeparationResultDto, CashSessionSeparationRecordDto } from '../types/cashSessionSeparation';

const defaultApiBaseUrl = '/api';
const API_BASE_URL = import.meta.env.VITE_API_URL || defaultApiBaseUrl;

export const resolveMediaUrl = (url?: string | null): string | undefined => {
  if (!url) return undefined;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (!url.startsWith('/')) return url;
  if (url.startsWith('/uploads/')) {
    const apiUrl = new URL(API_BASE_URL, window.location.origin);
    const apiPath = apiUrl.pathname.replace(/\/$/, '');
    return `${apiUrl.origin}${apiPath}${url}`;
  }
  if (API_BASE_URL === defaultApiBaseUrl) return url;

  const apiUrl = new URL(API_BASE_URL, window.location.origin);
  return `${apiUrl.origin}${url}`;
};

export interface AxiosRequestConfigWithSkipLog extends AxiosRequestConfig {
  skipErrorLog?: boolean;
}

// Crear instancia de axios
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor para agregar token a todas las requests
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor para manejar errores (ej: token expirado)
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // No redirigir si es un request de login (credenciales inválidas)
      const isLoginRequest = error.config?.url?.includes('/auth/login');
      
      if (!isLoginRequest) {
        // Token expirado en rutas protegidas, limpia localStorage y redirige a login
        localStorage.removeItem('accessToken');
        localStorage.removeItem('user');
        localStorage.removeItem('branchId');
        window.location.href = '/login';
      }
    }
    
    const errorConfig = error.config as { skipErrorLog?: boolean } | undefined;
    const skipErrorLog = errorConfig?.skipErrorLog === true;
    
    // Log detallado para debugging (solo en desarrollo)
    if (import.meta.env.DEV && !skipErrorLog) {
      console.error('[API Error]', getDetailedError(error));
    }
    
    return Promise.reject(error);
  }
);

// ======== AUTH ========
export const authApi = {
  login: (email: string, password: string): Promise<AxiosResponse<AuthResponse>> =>
    apiClient.post<AuthResponse>('/auth/login', { email, password }),
};

// ======== BRANCHES ========
export const branchApi = {
  getCurrent: (): Promise<AxiosResponse<BranchDto>> =>
    apiClient.get<BranchDto>('/branches/current'),
  updateCurrent: (data: UpdateBranchDto): Promise<AxiosResponse<BranchDto>> =>
    apiClient.put<BranchDto>('/branches/current', data),
  uploadLogo: (image: File): Promise<AxiosResponse<BranchDto>> => {
    const formData = new FormData();
    formData.append('image', image);
    return apiClient.post<BranchDto>('/branches/current/logo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  deleteLogo: (): Promise<AxiosResponse<BranchDto>> =>
    apiClient.delete<BranchDto>('/branches/current/logo'),
};

// ======== USERS ========
export const userApi = {
  getEmployeeOptions: (): Promise<AxiosResponse<UserEmployeeOptionDto[]>> =>
    apiClient.get<UserEmployeeOptionDto[]>('/users/employee-options'),
  getAll: (): Promise<AxiosResponse<UserDto[]>> => 
    apiClient.get<UserDto[]>('/users'),
  getById: (id: string): Promise<AxiosResponse<UserDto>> => 
    apiClient.get<UserDto>(`/users/${id}`),
  create: (data: CreateUserDto): Promise<AxiosResponse<UserDto>> => 
    apiClient.post<UserDto>('/users', data),
  update: (id: string, data: UpdateUserDto): Promise<AxiosResponse<UserDto>> => 
    apiClient.put<UserDto>(`/users/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/users/${id}`),
  assignRoles: (id: string, roleIds: string[]): Promise<AxiosResponse<void>> => 
    apiClient.post<void>(`/users/${id}/roles`, { roleIds }),
  setKdsPin: (id: string, pin?: string): Promise<AxiosResponse<{ success: boolean; message: string }>> =>
    apiClient.post<{ success: boolean; message: string }>(`/users/${id}/kds-pin`, { pin }),
  changePassword: (id: string, currentPassword: string, newPassword: string): Promise<AxiosResponse<{ success: boolean; message: string }>> =>
    apiClient.post<{ success: boolean; message: string }>(`/users/${id}/change-password`, { currentPassword, newPassword }),
  resetPassword: (id: string, temporaryPassword: string): Promise<AxiosResponse<{ message: string }>> =>
    apiClient.post(`/users/${id}/reset-password`, { temporaryPassword }),
};

// ======== ROLES ========
export const roleApi = {
  getAll: (): Promise<AxiosResponse<RoleDto[]>> => 
    apiClient.get<RoleDto[]>('/roles'),
  getById: (id: string): Promise<AxiosResponse<RoleDto>> => 
    apiClient.get<RoleDto>(`/roles/${id}`),
  create: (data: CreateRoleDto): Promise<AxiosResponse<RoleDto>> => 
    apiClient.post<RoleDto>('/roles', data),
  update: (id: string, data: UpdateRoleDto): Promise<AxiosResponse<RoleDto>> => 
    apiClient.put<RoleDto>(`/roles/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/roles/${id}`),
  assignPermissions: (id: string, permissionIds: string[]): Promise<AxiosResponse<void>> => 
    apiClient.post<void>(`/roles/${id}/permissions`, { permissionIds }),
};

// ======== PERMISSIONS ========
export const permissionApi = {
  getAll: (): Promise<AxiosResponse<PermissionDto[]>> => 
    apiClient.get<PermissionDto[]>('/permissions'),
  getById: (id: string): Promise<AxiosResponse<PermissionDto>> => 
    apiClient.get<PermissionDto>(`/permissions/${id}`),
  create: (data: CreatePermissionDto): Promise<AxiosResponse<PermissionDto>> => 
    apiClient.post<PermissionDto>('/permissions', data),
  update: (id: string, data: UpdatePermissionDto): Promise<AxiosResponse<PermissionDto>> => 
    apiClient.put<PermissionDto>(`/permissions/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/permissions/${id}`),
};

// ======== EMPLOYEES ========
export const employeeApi = {
  getPage: (pageNumber = 1, pageSize = 10, onlyActive = true, search = '') =>
    apiClient.get<{ items: EmployeeDto[]; totalCount: number; pageNumber: number; pageSize: number }>('/employees/paged',
      { params: { pageNumber, pageSize, onlyActive, search } }),
  getUniforms: (id: string) => apiClient.get<import('../types/employeeUniforms').EmployeeUniformHistory>(`/employees/${id}/uniforms`),
  deliverUniforms: (id: string, data: import('../types/employeeUniforms').UniformDeliveryInput) =>
    apiClient.post<import('../types/employeeUniforms').UniformDelivery>(`/employees/${id}/uniforms/deliveries`, data),
  returnUniform: (id: string, itemId: string, data: import('../types/employeeUniforms').UniformReturnInput) =>
    apiClient.post<import('../types/employeeUniforms').UniformReturn>(`/employees/${id}/uniforms/items/${itemId}/returns`, data),
  cancelUniformDelivery: (id: string, deliveryId: string, reason: string) =>
    apiClient.post<import('../types/employeeUniforms').UniformDelivery>(`/employees/${id}/uniforms/deliveries/${deliveryId}/cancel`, { reason }),
  getAccessOptions: () => apiClient.get<import('../types').EmployeeAccessOptionsDto>('/employees/access-options'),
  getAll: (pageNumber = 1, pageSize = 10, onlyActive = true): Promise<AxiosResponse<EmployeeDto[]>> =>
    apiClient.get<EmployeeDto[]>('/employees', { params: { pageNumber, pageSize, onlyActive } }),
  getById: (id: string): Promise<AxiosResponse<EmployeeDto>> =>
    apiClient.get<EmployeeDto>(`/employees/${id}`),
  create: (data: CreateEmployeeDto): Promise<AxiosResponse<EmployeeDto>> =>
    apiClient.post<EmployeeDto>('/employees', data),
  update: (id: string, data: UpdateEmployeeDto): Promise<AxiosResponse<EmployeeDto>> =>
    apiClient.put<EmployeeDto>(`/employees/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/employees/${id}`),
};

// ======== POSITIONS ========
export const positionApi = {
  getAll: (pageNumber = 1, pageSize = 50): Promise<AxiosResponse<PaginatedResult<PositionDto>>> => 
    apiClient.get<PaginatedResult<PositionDto>>('/positions', { params: { pageNumber, pageSize } }),
  getById: (id: string): Promise<AxiosResponse<PositionDto>> => 
    apiClient.get<PositionDto>(`/positions/${id}`),
  create: (data: CreatePositionDto): Promise<AxiosResponse<PositionDto>> => 
    apiClient.post<PositionDto>('/positions', data),
  update: (id: string, data: UpdatePositionDto): Promise<AxiosResponse<PositionDto>> => 
    apiClient.put<PositionDto>(`/positions/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/positions/${id}`),
};

// ======================== Scheduling API ========================

export const workAreaApi = {
  getAll: (branchId: string): Promise<AxiosResponse<WorkAreaDto[]>> => 
    apiClient.get<WorkAreaDto[]>('/scheduling/work-areas', { params: { branchId } }),
  getById: (id: string): Promise<AxiosResponse<WorkAreaDto>> => 
    apiClient.get<WorkAreaDto>(`/scheduling/work-areas/${id}`),
  create: (data: CreateWorkAreaDto): Promise<AxiosResponse<WorkAreaDto>> => 
    apiClient.post<WorkAreaDto>('/scheduling/work-areas', data),
  update: (id: string, data: UpdateWorkAreaDto): Promise<AxiosResponse<WorkAreaDto>> => 
    apiClient.put<WorkAreaDto>(`/scheduling/work-areas/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/scheduling/work-areas/${id}`),
};

export const workRoleApi = {
  getAll: (workAreaId?: string): Promise<AxiosResponse<WorkRoleDto[]>> => 
    apiClient.get<WorkRoleDto[]>('/scheduling/work-roles', { params: { workAreaId } }),
  getById: (id: string): Promise<AxiosResponse<WorkRoleDto>> => 
    apiClient.get<WorkRoleDto>(`/scheduling/work-roles/${id}`),
  create: (data: CreateWorkRoleDto): Promise<AxiosResponse<WorkRoleDto>> => 
    apiClient.post<WorkRoleDto>('/scheduling/work-roles', data),
  update: (id: string, data: UpdateWorkRoleDto): Promise<AxiosResponse<WorkRoleDto>> => 
    apiClient.put<WorkRoleDto>(`/scheduling/work-roles/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/scheduling/work-roles/${id}`),
};

export const employeeWorkRoleApi = {
  getByEmployee: (employeeId: string): Promise<AxiosResponse<EmployeeWorkRoleDto[]>> => 
    apiClient.get<EmployeeWorkRoleDto[]>(`/scheduling/employees/${employeeId}/work-roles`),
  assign: (data: AssignWorkRolesDto): Promise<AxiosResponse<EmployeeWorkRoleDto[]>> => 
    apiClient.post<EmployeeWorkRoleDto[]>(`/scheduling/employees/${data.employeeId}/work-roles`, data),
  remove: (employeeId: string, workRoleId: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/scheduling/employees/${employeeId}/work-roles/${workRoleId}`),
};

export const employeeAvailabilityApi = {
  getByEmployee: (employeeId: string, month?: number, year?: number): Promise<AxiosResponse<EmployeeAvailabilityDto[]>> => 
    apiClient.get<EmployeeAvailabilityDto[]>(`/scheduling/employees/${employeeId}/availability`, { params: { month, year } }),
  add: (data: CreateEmployeeAvailabilityDto): Promise<AxiosResponse<EmployeeAvailabilityDto>> => 
    apiClient.post<EmployeeAvailabilityDto>(`/scheduling/employees/${data.employeeId}/availability`, data),
  remove: (employeeId: string, id: string): Promise<AxiosResponse<void>> => 
    apiClient.delete<void>(`/scheduling/employees/${employeeId}/availability/${id}`),
};

// ======================== Payroll API ========================

export const payrollApi = {
  getConfiguration: (): Promise<AxiosResponse<PayrollConfigurationDto | null>> =>
    apiClient.get<PayrollConfigurationDto | null>('/payroll/configuration'),
  updateConfiguration: (data: CreatePayrollConfigurationDto): Promise<AxiosResponse<PayrollConfigurationDto>> =>
    apiClient.put<PayrollConfigurationDto>('/payroll/configuration', data),
  getSummary: (year: number, month: number): Promise<AxiosResponse<EmployeePayrollSummaryDto[]>> =>
    apiClient.get<EmployeePayrollSummaryDto[]>('/payroll/summary', { params: { year, month } }),
  getAdvances: (employeeId?: string, year?: number, month?: number): Promise<AxiosResponse<PayrollAdvanceDto[]>> =>
    apiClient.get<PayrollAdvanceDto[]>('/payroll/advances', { params: { employeeId, year, month } }),
  createAdvance: (data: CreatePayrollAdvanceDto): Promise<AxiosResponse<PayrollAdvanceDto>> =>
    apiClient.post<PayrollAdvanceDto>('/payroll/advances', data),
  deleteAdvance: (advanceId: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/payroll/advances/${advanceId}`),
  getConsumptions: (employeeId?: string, year?: number, month?: number): Promise<AxiosResponse<EmployeeConsumptionDto[]>> =>
    apiClient.get<EmployeeConsumptionDto[]>('/payroll/consumptions', { params: { employeeId, year, month } }),
  createConsumption: (data: CreateEmployeeConsumptionDto): Promise<AxiosResponse<EmployeeConsumptionDto>> =>
    apiClient.post<EmployeeConsumptionDto>('/payroll/consumptions', data),
  deleteConsumption: (consumptionId: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/payroll/consumptions/${consumptionId}`),
  getAdjustments: (employeeId?: string, year?: number, month?: number): Promise<AxiosResponse<PayrollAdjustmentDto[]>> =>
    apiClient.get<PayrollAdjustmentDto[]>('/payroll/adjustments', { params: { employeeId, year, month } }),
  createAdjustment: (data: CreatePayrollAdjustmentDto): Promise<AxiosResponse<PayrollAdjustmentDto>> =>
    apiClient.post<PayrollAdjustmentDto>('/payroll/adjustments', data),
  deleteAdjustment: (adjustmentId: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/payroll/adjustments/${adjustmentId}`),
  generateRoles: (year: number, month: number, employeeId?: string): Promise<AxiosResponse<GeneratePayrollRolesResultDto>> =>
    apiClient.post<GeneratePayrollRolesResultDto>('/payroll/roles/generate', null, { params: { year, month, employeeId } }),
  getRolesByEmployee: (employeeId: string): Promise<AxiosResponse<PayrollRoleDto[]>> =>
    apiClient.get<PayrollRoleDto[]>(`/payroll/roles/employee/${employeeId}`),
  getRoleDetail: (roleId: string): Promise<AxiosResponse<PayrollRoleFullDto>> =>
    apiClient.get<PayrollRoleFullDto>(`/payroll/roles/${roleId}`),
  updateRoleStatus: (roleId: string, data: UpdatePayrollRoleStatusDto): Promise<AxiosResponse<PayrollRoleDto>> =>
    apiClient.patch<PayrollRoleDto>(`/payroll/roles/${roleId}/status`, data),
  markRoleAsPaid: (roleId: string, receipt: File): Promise<AxiosResponse<PayrollRoleDto>> => {
    const formData = new FormData();
    formData.append('receipt', receipt);
    return apiClient.patch<PayrollRoleDto>(`/payroll/roles/${roleId}/paid`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  getPaymentReceipt: (roleId: string): Promise<AxiosResponse<Blob>> =>
    apiClient.get<Blob>(`/payroll/roles/${roleId}/payment-receipt`, { responseType: 'blob' }),
};

export const scheduleConfigurationApi = {
  get: (branchId: string): Promise<AxiosResponse<ScheduleConfigurationDto>> => 
    apiClient.get<ScheduleConfigurationDto>('/scheduling/configuration', { params: { branchId } }),
  create: (data: CreateScheduleConfigurationDto): Promise<AxiosResponse<ScheduleConfigurationDto>> => 
    apiClient.post<ScheduleConfigurationDto>('/scheduling/configuration', data),
  update: (id: string, data: UpdateScheduleConfigurationDto): Promise<AxiosResponse<ScheduleConfigurationDto>> => 
    apiClient.put<ScheduleConfigurationDto>(`/scheduling/configuration/${id}`, data),
};

export const scheduleShiftApi = {
  getMonthly: (branchId: string, year: number, month: number): Promise<AxiosResponse<ShiftAssignmentDto[]>> =>
    apiClient.get<ShiftAssignmentDto[]>('/scheduling/shifts', { params: { branchId, year, month } }),
  getByDate: (branchId: string, date: string): Promise<AxiosResponse<ShiftAssignmentDto[]>> =>
    apiClient.get<ShiftAssignmentDto[]>('/scheduling/shifts/by-date', { params: { branchId, date } }),
  getByEmployee: (employeeId: string, year: number, month: number): Promise<AxiosResponse<ShiftAssignmentDto[]>> =>
    apiClient.get<ShiftAssignmentDto[]>(`/scheduling/employees/${employeeId}/shifts`, { params: { year, month } }),
  generate: (year: number, month: number, weeklyFreeDaysPattern?: number[]): Promise<AxiosResponse<ShiftGenerationResultDto>> =>
    apiClient.post<ShiftGenerationResultDto>('/scheduling/shifts/generate', {
      year,
      month,
      ...(weeklyFreeDaysPattern ? { weeklyFreeDaysPattern } : {})
    }),
  generateWeekly: (
    year: number,
    month: number,
    rangeStartDate: string,
    rangeEndDate: string,
    weeklyFreeDaysPattern?: number[]
  ): Promise<AxiosResponse<ShiftGenerationResultDto>> =>
    apiClient.post<ShiftGenerationResultDto>('/scheduling/shifts/generate', {
      year,
      month,
      rangeStartDate,
      rangeEndDate,
      ...(weeklyFreeDaysPattern ? { weeklyFreeDaysPattern } : {})
    }),
  getFreeEmployees: (branchId: string, date: string): Promise<AxiosResponse<EmployeeDto[]>> =>
    apiClient.get<EmployeeDto[]>('/scheduling/shifts/free-employees', { params: { branchId, date } }),
    create: (data: CreateShiftAssignmentDto): Promise<AxiosResponse<ShiftAssignmentDto>> =>
      apiClient.post<ShiftAssignmentDto>('/scheduling/shifts', data),
    replaceWeek: (
      branchId: string,
      startDate: string,
      endDate: string,
      assignments: CreateShiftAssignmentDto[]
    ): Promise<AxiosResponse<ShiftAssignmentDto[]>> =>
      apiClient.post<ShiftAssignmentDto[]>('/scheduling/shifts/replace-week', {
        branchId,
        startDate,
        endDate,
        assignments,
      }),
    getEligibleEmployees: (): Promise<AxiosResponse<EmployeeDto[]>> =>
    apiClient.get<EmployeeDto[]>('/scheduling/employees/eligible'),
  update: (id: string, data: UpdateShiftAssignmentDto): Promise<AxiosResponse<ShiftAssignmentDto>> =>
    apiClient.put<ShiftAssignmentDto>(`/scheduling/shifts/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/scheduling/shifts/${id}`),
};

export const shiftTemplateApi = {
  getAll: (branchId: string, dayOfWeek?: number): Promise<AxiosResponse<ShiftTemplateDto[]>> =>
    apiClient.get<ShiftTemplateDto[]>('/scheduling/shift-templates', { params: { branchId, dayOfWeek } }),
  getImpact: (id: string): Promise<AxiosResponse<ShiftTemplateImpactDto>> =>
    apiClient.get<ShiftTemplateImpactDto>(`/scheduling/shift-templates/${id}/impact`),
  create: (data: CreateShiftTemplateDto): Promise<AxiosResponse<ShiftTemplateDto>> =>
    apiClient.post<ShiftTemplateDto>('/scheduling/shift-templates', data),
  update: (id: string, data: UpdateShiftTemplateDto): Promise<AxiosResponse<ShiftTemplateDto>> =>
    apiClient.put<ShiftTemplateDto>(`/scheduling/shift-templates/${id}`, data),
  delete: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/scheduling/shift-templates/${id}`),
};

export const tableServiceApi = {
  getTables: (branchId: string): Promise<AxiosResponse<RestaurantTableDto[]>> =>
    apiClient.get<RestaurantTableDto[]>('/tableservice/tables', { params: { branchId } }),
  createTable: (data: CreateRestaurantTableDto): Promise<AxiosResponse<RestaurantTableDto>> =>
    apiClient.post<RestaurantTableDto>('/tableservice/tables', data),
  updateTable: (id: string, data: UpdateRestaurantTableDto): Promise<AxiosResponse<RestaurantTableDto>> =>
    apiClient.put<RestaurantTableDto>(`/tableservice/tables/${id}`, data),
  deleteTable: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/tableservice/tables/${id}`),
  regenerateTableToken: (id: string): Promise<AxiosResponse<RestaurantTableDto>> =>
    apiClient.post<RestaurantTableDto>(`/tableservice/tables/${id}/regenerate-token`),
  getRequests: (status?: TableServiceRequestStatus): Promise<AxiosResponse<TableServiceRequestDto[]>> =>
    apiClient.get<TableServiceRequestDto[]>('/tableservice/requests', { params: { status } }),
  getActiveRequests: (): Promise<AxiosResponse<TableServiceRequestDto[]>> =>
    apiClient.get('/tableservice/requests', { params: { activeOnly: true } }),
  takeRequest: (id: string): Promise<AxiosResponse<TableServiceRequestDto>> =>
    apiClient.post<TableServiceRequestDto>(`/tableservice/requests/${id}/take`),
  setRequestStatus: (id: string, data: SetTableServiceRequestStatusDto): Promise<AxiosResponse<TableServiceRequestDto>> =>
    apiClient.post<TableServiceRequestDto>(`/tableservice/requests/${id}/status`, data),
  getPublicTable: (token: string): Promise<AxiosResponse<PublicTableInfoDto>> =>
    apiClient.get<PublicTableInfoDto>(`/tableservice/public/table/${token}`),
  getPublicActiveRequest: (token: string): Promise<AxiosResponse<PublicActiveTableRequestDto | null>> =>
    apiClient.get<PublicActiveTableRequestDto | null>(`/tableservice/public/table/${token}/active-request`),
  getPublicTableMenu: (token: string): Promise<AxiosResponse<PublicTableMenuDto>> =>
    apiClient.get<PublicTableMenuDto>(`/tableservice/public/table/${token}/menu`),
  getActivePublicTableOrder: (token: string): Promise<AxiosResponse<OrderDto | null>> =>
    apiClient.get<OrderDto | null>(`/tableservice/public/table/${token}/order`),
  createPublicRequest: (data: PublicCreateTableServiceRequestDto): Promise<AxiosResponse<TableServiceRequestDto>> =>
    apiClient.post<TableServiceRequestDto>('/tableservice/public/request', data),
  createPublicDraftOrder: (data: PublicCreateDraftOrderDto): Promise<AxiosResponse<PublicDraftOrderResultDto>> =>
    apiClient.post<PublicDraftOrderResultDto>('/tableservice/public/order-draft', data),
  getPublicRequestStatus: (id: string): Promise<AxiosResponse<PublicRequestStatusDto>> =>
    apiClient.get<PublicRequestStatusDto>(`/tableservice/public/request/${id}`),
};

// Export the external specialDateTemplateApi service
export { specialDateTemplateApi } from './specialDateTemplateApi';

// ======================== Inventario API ========================

export const inventoryApi = {
  getReconciliation: (params?: { articleId?: string; warehouseId?: string; search?: string; severity?: string; page?: number; pageSize?: number }) =>
    apiClient.get<import('../types/inventoryReconciliation').InventoryReconciliationDto>('/inventory/conciliacion', { params }),
  getMovementTrace: (id: string) =>
    apiClient.get<import('../types/inventoryReconciliation').StockMovementTraceDto>(`/inventory/movimientos/${id}/origen`),
  // Unidades de medida
  getUnits: (): Promise<AxiosResponse<MeasurementUnitDto[]>> =>
    apiClient.get<MeasurementUnitDto[]>('/inventory/unidades'),
  createUnit: (data: CreateMeasurementUnitDto): Promise<AxiosResponse<MeasurementUnitDto>> =>
    apiClient.post<MeasurementUnitDto>('/inventory/unidades', data),
  updateUnit: (id: string, data: CreateMeasurementUnitDto): Promise<AxiosResponse<MeasurementUnitDto>> =>
    apiClient.put<MeasurementUnitDto>(`/inventory/unidades/${id}`, data),
  deleteUnit: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/inventory/unidades/${id}`),

  // Conversiones
  getConversions: (): Promise<AxiosResponse<UnitConversionDto[]>> =>
    apiClient.get<UnitConversionDto[]>('/inventory/conversiones'),
  createConversion: (data: CreateUnitConversionDto): Promise<AxiosResponse<UnitConversionDto>> =>
    apiClient.post<UnitConversionDto>('/inventory/conversiones', data),
  deleteConversion: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/inventory/conversiones/${id}`),

  // Categorías
  getCategories: (): Promise<AxiosResponse<InventoryCategoryDto[]>> =>
    apiClient.get<InventoryCategoryDto[]>('/inventory/categorias'),
  createCategory: (data: CreateInventoryCategoryDto): Promise<AxiosResponse<InventoryCategoryDto>> =>
    apiClient.post<InventoryCategoryDto>('/inventory/categorias', data),
  updateCategory: (id: string, data: CreateInventoryCategoryDto): Promise<AxiosResponse<InventoryCategoryDto>> =>
    apiClient.put<InventoryCategoryDto>(`/inventory/categorias/${id}`, data),
  deleteCategory: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/inventory/categorias/${id}`),

  // Artículos
  getArticles: (params?: { activeOnly?: boolean; type?: ArticleType; categoryId?: string }): Promise<AxiosResponse<InventoryArticleDto[]>> =>
    apiClient.get<InventoryArticleDto[]>('/inventory/articulos', { params }),
  getArticle: (id: string): Promise<AxiosResponse<InventoryArticleDto>> =>
    apiClient.get<InventoryArticleDto>(`/inventory/articulos/${id}`),
  getArticleMenuUsage: (id: string): Promise<AxiosResponse<ArticleMenuUsageDto[]>> =>
    apiClient.get<ArticleMenuUsageDto[]>(`/inventory/articulos/${id}/usos-menu`),
  createArticle: (data: CreateInventoryArticleDto): Promise<AxiosResponse<InventoryArticleDto>> =>
    apiClient.post<InventoryArticleDto>('/inventory/articulos', data),
  updateArticle: (id: string, data: UpdateInventoryArticleDto): Promise<AxiosResponse<InventoryArticleDto>> =>
    apiClient.put<InventoryArticleDto>(`/inventory/articulos/${id}`, data),
  deleteArticle: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/inventory/articulos/${id}`),

  // Bodegas
  getWarehouses: (activeOnly?: boolean): Promise<AxiosResponse<WarehouseDto[]>> =>
    apiClient.get<WarehouseDto[]>('/inventory/bodegas', { params: { activeOnly } }),
  createWarehouse: (data: CreateWarehouseDto): Promise<AxiosResponse<WarehouseDto>> =>
    apiClient.post<WarehouseDto>('/inventory/bodegas', data),
  updateWarehouse: (id: string, data: WarehouseDto): Promise<AxiosResponse<WarehouseDto>> =>
    apiClient.put<WarehouseDto>(`/inventory/bodegas/${id}`, data),
  deleteWarehouse: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/inventory/bodegas/${id}`),

  // Stock
  getStock: (params?: { warehouseId?: string; categoryId?: string; lowStockOnly?: boolean }): Promise<AxiosResponse<WarehouseStockDto[]>> =>
    apiClient.get<WarehouseStockDto[]>('/inventory/stock', { params }),
  getAlerts: (): Promise<AxiosResponse<StockAlertDto[]>> =>
    apiClient.get<StockAlertDto[]>('/inventory/alertas'),

  // Movimientos
  getMovements: (params?: {
    articleId?: string;
    warehouseId?: string;
    type?: MovementType;
    from?: string;
    to?: string;
    pageSize?: number;
  }): Promise<AxiosResponse<StockMovementDto[]>> =>
    apiClient.get<StockMovementDto[]>('/inventory/movimientos', { params }),
  registerMovement: (data: RegisterMovementDto): Promise<AxiosResponse<StockMovementDto>> =>
    apiClient.post<StockMovementDto>('/inventory/movimientos', data),
  registerInitialInventory: (data: RegisterInitialInventoryDto): Promise<AxiosResponse<StockMovementDto[]>> =>
    apiClient.post<StockMovementDto[]>('/inventory/movimientos/inventario-inicial', data),

  // Producción
  getProductionOptions: (): Promise<AxiosResponse<{
    articles: InventoryArticleDto[]; warehouses: WarehouseDto[];
    units: MeasurementUnitDto[]; conversions: UnitConversionDto[];
  }>> => apiClient.get('/inventory/produccion/opciones'),
  getProductionRecipes: (activeOnly?: boolean): Promise<AxiosResponse<ProductionRecipeDto[]>> =>
    apiClient.get<ProductionRecipeDto[]>('/inventory/produccion/recetas', { params: { activeOnly } }),
  getProductionRecipeByArticle: (articleId: string): Promise<AxiosResponse<ProductionRecipeDto>> =>
    apiClient.get<ProductionRecipeDto>(`/inventory/produccion/recetas/articulo/${articleId}`),
  upsertProductionRecipe: (data: UpsertProductionRecipeDto): Promise<AxiosResponse<ProductionRecipeDto>> =>
    apiClient.put<ProductionRecipeDto>('/inventory/produccion/recetas', data),
  getProductionRecipeOperationalSheetPdf: (id: string): Promise<AxiosResponse<Blob>> =>
    apiClient.get<Blob>(`/inventory/produccion/recetas/${id}/ficha-operativa/pdf`, { responseType: 'blob' }),
  getProductionOrders: (params?: {
    outputArticleId?: string;
    warehouseId?: string;
    from?: string;
    to?: string;
    pageSize?: number;
  }): Promise<AxiosResponse<ProductionOrderDto[]>> =>
    apiClient.get<ProductionOrderDto[]>('/inventory/produccion/ordenes', { params }),
  registerProduction: (data: RegisterProductionDto): Promise<AxiosResponse<ProductionOrderDto>> =>
    apiClient.post<ProductionOrderDto>('/inventory/produccion/ordenes', data),
};

// ======================== Menú API ========================

export const menuApi = {
  // Categorías
  getCategories: (): Promise<AxiosResponse<MenuCategoryDto[]>> =>
    apiClient.get<MenuCategoryDto[]>('/menu/categorias'),
  createCategory: (data: CreateMenuCategoryDto): Promise<AxiosResponse<MenuCategoryDto>> =>
    apiClient.post<MenuCategoryDto>('/menu/categorias', data),
  updateCategory: (id: string, data: MenuCategoryDto): Promise<AxiosResponse<MenuCategoryDto>> =>
    apiClient.put<MenuCategoryDto>(`/menu/categorias/${id}`, data),
  deleteCategory: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/menu/categorias/${id}`),

  // Items
  getItems: (params?: { categoryId?: string; activeOnly?: boolean; availableOnly?: boolean; lightweight?: boolean }): Promise<AxiosResponse<MenuItemDto[]>> =>
    apiClient.get<MenuItemDto[]>('/menu/items', { params }),
  getItem: (id: string): Promise<AxiosResponse<MenuItemDetailDto>> =>
    apiClient.get<MenuItemDetailDto>(`/menu/items/${id}`),
  getOperationalSheetPdf: (id: string): Promise<AxiosResponse<Blob>> =>
    apiClient.get<Blob>(`/menu/items/${id}/ficha-operativa/pdf`, { responseType: 'blob' }),
  getAvailability: (params?: { categoryId?: string; activeOnly?: boolean; availableOnly?: boolean }): Promise<AxiosResponse<MenuItemAvailabilityDto[]>> =>
    apiClient.get<MenuItemAvailabilityDto[]>('/menu/items/disponibilidad', { params }),
  getProfitability: (params?: { categoryId?: string; activeOnly?: boolean; availableOnly?: boolean }): Promise<AxiosResponse<MenuItemProfitabilityDto[]>> =>
    apiClient.get<MenuItemProfitabilityDto[]>('/menu/rentabilidad', { params }),
  createItem: (data: CreateMenuItemDto): Promise<AxiosResponse<MenuItemDto>> =>
    apiClient.post<MenuItemDto>('/menu/items', data),
  updateItem: (id: string, data: UpdateMenuItemDto): Promise<AxiosResponse<MenuItemDto>> =>
    apiClient.put<MenuItemDto>(`/menu/items/${id}`, data),
  uploadItemImage: (id: string, image: File): Promise<AxiosResponse<MenuItemDto>> => {
    const formData = new FormData();
    formData.append('image', image);
    return apiClient.post<MenuItemDto>(`/menu/items/${id}/image`, formData, {
      headers: { 'Content-Type': undefined },
    });
  },
  deleteItemImage: (id: string): Promise<AxiosResponse<MenuItemDto>> =>
    apiClient.delete<MenuItemDto>(`/menu/items/${id}/image`),
  deleteItem: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/menu/items/${id}`),

  // Receta
  upsertRecipe: (itemId: string, ingredientes: UpsertRecipeIngredientDto[]): Promise<AxiosResponse<RecipeIngredientDto[]>> =>
    apiClient.put<RecipeIngredientDto[]>(`/menu/items/${itemId}/receta`, ingredientes),
  deleteIngredient: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/menu/receta/${id}`),
  getSubRecipes: (activeOnly?: boolean): Promise<AxiosResponse<SubRecipeDto[]>> =>
    apiClient.get<SubRecipeDto[]>('/menu/subrecetas', { params: activeOnly !== undefined ? { activeOnly } : undefined }),
  createSubRecipe: (data: UpsertSubRecipeDto): Promise<AxiosResponse<SubRecipeDto>> =>
    apiClient.post<SubRecipeDto>('/menu/subrecetas', data),
  updateSubRecipe: (id: string, data: UpsertSubRecipeDto): Promise<AxiosResponse<SubRecipeDto>> =>
    apiClient.put<SubRecipeDto>(`/menu/subrecetas/${id}`, data),
  deleteSubRecipe: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/menu/subrecetas/${id}`),
  upsertModifiers: (itemId: string, groups: UpsertMenuItemModifierGroupDto[]): Promise<AxiosResponse<MenuItemModifierGroupDto[]>> =>
    apiClient.put<MenuItemModifierGroupDto[]>(`/menu/items/${itemId}/modifiers`, groups),
  upsertPreparation: (itemId: string, preparation: UpsertMenuItemPreparationDto): Promise<AxiosResponse<MenuItemPreparationDto>> =>
    apiClient.put<MenuItemPreparationDto>(`/menu/items/${itemId}/preparacion`, preparation),

};

// ======================== POS API ========================

export const posApi = {
  recalculatePromotions: (id: string) => apiClient.post<OrderDto>(`/pos/ordenes/${id}/promociones/recalcular`),
  transferOrderTable: (orderId: string, dto: { requestId: string; fromTableId: string; toTableId: string }): Promise<AxiosResponse<OrderDto>> =>
    apiClient.post(`/pos/ordenes/${orderId}/trasladar-mesa`, dto),
  correctOrderItem: (id: string, data: { requestId: string; replace: boolean; disposition: string; reason: string; modifierSelections: { modifierOptionId: string; quantity: number }[] }) =>
    apiClient.post<OrderDto>(`/pos/ordenes/items/${id}/corregir`, data),
  // Estaciones
  getStations: (): Promise<AxiosResponse<WorkStationDto[]>> =>
    apiClient.get<WorkStationDto[]>('/pos/estaciones'),
  createStation: (data: CreateWorkStationDto): Promise<AxiosResponse<WorkStationDto>> =>
    apiClient.post<WorkStationDto>('/pos/estaciones', data),
  updateStation: (id: string, data: UpdateWorkStationDto): Promise<AxiosResponse<WorkStationDto>> =>
    apiClient.put<WorkStationDto>(`/pos/estaciones/${id}`, data),
  deleteStation: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/pos/estaciones/${id}`),

  // Posición de mesas
  getPromotions: (params?: { activeOnly?: boolean }): Promise<AxiosResponse<PromotionDto[]>> =>
    apiClient.get<PromotionDto[]>('/pos/promociones', { params }),
  getActivePromotions: (): Promise<AxiosResponse<PromotionDto[]>> =>
    apiClient.get<PromotionDto[]>('/pos/promociones/activas'),
  createPromotion: (data: UpsertPromotionDto): Promise<AxiosResponse<PromotionDto>> =>
    apiClient.post<PromotionDto>('/pos/promociones', data),
  updatePromotion: (id: string, data: UpsertPromotionDto): Promise<AxiosResponse<PromotionDto>> =>
    apiClient.put<PromotionDto>(`/pos/promociones/${id}`, data),
  deletePromotion: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/pos/promociones/${id}`),

  updateTablePosition: (id: string, posX: number, posY: number): Promise<AxiosResponse<void>> =>
    apiClient.patch<void>(`/pos/tables/${id}/position`, { posX, posY }),

  // Órdenes
  getOrders: (params?: { status?: string; type?: string; tableId?: string; activeOnly?: boolean }): Promise<AxiosResponse<OrderDto[]>> =>
    apiClient.get<OrderDto[]>('/pos/ordenes', { params }),
  getActiveOrderSummaries: (): Promise<AxiosResponse<ActiveOrderSummaryDto[]>> =>
    apiClient.get<ActiveOrderSummaryDto[]>('/pos/ordenes/activas/resumen'),
  getOrden: (id: string): Promise<AxiosResponse<OrderDto>> =>
    apiClient.get<OrderDto>(`/pos/ordenes/${id}`),
  updateDeliveryCharge: (id: string, amount: number, taxRateId?: string): Promise<AxiosResponse<OrderDto>> =>
    apiClient.put<OrderDto>(`/pos/ordenes/${id}/domicilio`, { amount, taxRateId }),
  getDeliveryTaxRates: (): Promise<AxiosResponse<TaxRateDto[]>> =>
    apiClient.get<TaxRateDto[]>('/pos/domicilios/tarifas'),
  getPrebill: (id: string): Promise<AxiosResponse<OrderPrebillDto>> =>
    apiClient.get<OrderPrebillDto>(`/pos/ordenes/${id}/precuenta`),
  createOrder: (data: CreateOrderDto): Promise<AxiosResponse<OrderDto>> =>
    apiClient.post<OrderDto>('/pos/ordenes', data),
  createDirectSale: (data: CreateOrderDto): Promise<AxiosResponse<OrderDto>> =>
    apiClient.post<OrderDto>('/pos/ventas-directas', data),
  updateItems: (id: string, items: CreateOrderItemDto[]): Promise<AxiosResponse<OrderDto>> =>
    apiClient.put<OrderDto>(`/pos/ordenes/${id}/items`, { items }),
  confirmOrder: (id: string): Promise<AxiosResponse<OrderDto>> =>
    apiClient.post<OrderDto>(`/pos/ordenes/${id}/confirmar`),
  deliverOrder: (id: string): Promise<AxiosResponse<OrderDto>> =>
    apiClient.post<OrderDto>(`/pos/ordenes/${id}/entregar`),
  cancelOrder: (id: string): Promise<AxiosResponse<OrderDto>> =>
    apiClient.post<OrderDto>(`/pos/ordenes/${id}/cancelar`),
  cancelOrderItem: (id: string): Promise<AxiosResponse<OrderDto>> =>
    apiClient.post<OrderDto>(`/pos/ordenes/items/${id}/cancelar`),
  updateOrderItemNotes: (id: string, notes?: string): Promise<AxiosResponse<OrderItemDto>> =>
    apiClient.patch<OrderItemDto>(`/pos/ordenes/items/${id}/observacion`, { notes }),
  setItemStatus: (id: string, estado: string): Promise<AxiosResponse<OrderItemDto>> =>
    apiClient.patch<OrderItemDto>(`/pos/ordenes/items/${id}/estado`, { estado }),

};

export const purchasesApi = {
  // Proveedores
  getSuppliers: (activeOnly?: boolean): Promise<AxiosResponse<SupplierDto[]>> =>
    apiClient.get<SupplierDto[]>('/purchases/proveedores', { params: activeOnly !== undefined ? { activeOnly } : undefined }),
  createSupplier: (data: CreateSupplierDto): Promise<AxiosResponse<SupplierDto>> =>
    apiClient.post<SupplierDto>('/purchases/proveedores', data),
  updateSupplier: (id: string, data: UpdateSupplierDto): Promise<AxiosResponse<SupplierDto>> =>
    apiClient.put<SupplierDto>(`/purchases/proveedores/${id}`, data),
  deleteSupplier: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/purchases/proveedores/${id}`),

  // Compras directas
  getPurchases: (params?: { status?: string; supplierId?: string; dateFrom?: string; dateTo?: string }): Promise<AxiosResponse<PurchaseDto[]>> =>
    apiClient.get<PurchaseDto[]>('/purchases/compras', { params }),
  getPurchase: (id: string): Promise<AxiosResponse<PurchaseDto>> =>
    apiClient.get<PurchaseDto>(`/purchases/compras/${id}`),
  createPurchase: (data: CreatePurchaseDto): Promise<AxiosResponse<PurchaseDto>> =>
    apiClient.post<PurchaseDto>('/purchases/compras', data),
  updatePurchase: (id: string, data: UpdatePurchaseDto): Promise<AxiosResponse<PurchaseDto>> =>
    apiClient.put<PurchaseDto>(`/purchases/compras/${id}`, data),
  importPurchaseXml: (data: FormData): Promise<AxiosResponse<PurchaseInvoiceImportDto>> =>
    apiClient.post<PurchaseInvoiceImportDto>('/purchases/compras/importar-xml', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  uploadPurchaseAttachment: (data: FormData): Promise<AxiosResponse<PurchaseAttachmentDto>> =>
    apiClient.post<PurchaseAttachmentDto>('/purchases/compras/adjuntos', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  anularPurchase: (id: string): Promise<AxiosResponse<PurchaseDto>> =>
    apiClient.post<PurchaseDto>(`/purchases/compras/${id}/anular`),
  deletePurchase: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/purchases/compras/${id}`),
};

export const financeApi = {
  getExpenseCatalogs: (): Promise<AxiosResponse<{ costCenters: CostCenterDto[]; categories: ExpenseCategoryDto[]; paymentMethods: PaymentMethodConfigDto[] }>> =>
    apiClient.get('/finance/expenses/catalogs'),
  getCostCenters: (activeOnly?: boolean): Promise<AxiosResponse<CostCenterDto[]>> =>
    apiClient.get<CostCenterDto[]>('/finance/cost-centers', { params: activeOnly !== undefined ? { activeOnly } : undefined }),
  createCostCenter: (data: UpsertCostCenterDto): Promise<AxiosResponse<CostCenterDto>> =>
    apiClient.post<CostCenterDto>('/finance/cost-centers', data),
  updateCostCenter: (id: string, data: UpsertCostCenterDto): Promise<AxiosResponse<CostCenterDto>> =>
    apiClient.put<CostCenterDto>(`/finance/cost-centers/${id}`, data),
  deleteCostCenter: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/finance/cost-centers/${id}`),

  getExpenseCategories: (params?: { activeOnly?: boolean; type?: string }): Promise<AxiosResponse<ExpenseCategoryDto[]>> =>
    apiClient.get<ExpenseCategoryDto[]>('/finance/expense-categories', { params }),
  createExpenseCategory: (data: UpsertExpenseCategoryDto): Promise<AxiosResponse<ExpenseCategoryDto>> =>
    apiClient.post<ExpenseCategoryDto>('/finance/expense-categories', data),
  updateExpenseCategory: (id: string, data: UpsertExpenseCategoryDto): Promise<AxiosResponse<ExpenseCategoryDto>> =>
    apiClient.put<ExpenseCategoryDto>(`/finance/expense-categories/${id}`, data),
  deleteExpenseCategory: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/finance/expense-categories/${id}`),

  getExpenses: (params?: {
    deliveryOrderId?: string;
    status?: string;
    costCenterId?: string;
    expenseCategoryId?: string;
    cashSessionId?: string;
    from?: string;
    to?: string;
    pageSize?: number;
  }): Promise<AxiosResponse<ExpenseDto[]>> =>
    apiClient.get<ExpenseDto[]>('/finance/expenses', { params }),
  getExpenseReport: (params?: {
    costCenterId?: string;
    expenseCategoryId?: string;
    from?: string;
    to?: string;
  }): Promise<AxiosResponse<ExpenseReportDto>> =>
    apiClient.get<ExpenseReportDto>('/finance/expenses/report', { params }),
  getIncomeStatement: (params?: { from?: string; to?: string }): Promise<AxiosResponse<IncomeStatementDto>> =>
    apiClient.get<IncomeStatementDto>('/finance/income-statement', { params }),
  getCostCenterProfitability: (params?: { from?: string; to?: string }): Promise<AxiosResponse<CostCenterProfitabilityReportDto>> =>
    apiClient.get<CostCenterProfitabilityReportDto>('/finance/cost-center-profitability', { params }),
  createExpense: (data: CreateExpenseDto): Promise<AxiosResponse<ExpenseDto>> =>
    apiClient.post<ExpenseDto>('/finance/expenses', data),
  cancelExpense: (id: string, reason?: string): Promise<AxiosResponse<ExpenseDto>> =>
    apiClient.post<ExpenseDto>(`/finance/expenses/${id}/cancel`, { reason }),
};

import type { CustomerDto, CreateCustomerDto, UpdateCustomerDto, CashRegisterDto, CreateCashRegisterDto, UpdateCashRegisterDto, CashSessionDto, OpenCashSessionDto, CloseCashSessionDto, OrderPaymentDto, AddOrderPaymentDto, ThermalReceiptDto, SalesProfitabilityReportDto, PaymentMethodConfigDto, CreatePaymentMethodConfigDto, UpdatePaymentMethodConfigDto, CardBankDto, CreateCardBankDto, UpdateCardBankDto, TaxRateDto, UpsertTaxRateDto, BranchTaxConfigDto, SriCertificateStatusDto, ElectronicDocumentDto, SmtpConfigDto, UpsertSmtpConfigDto, InvoiceTemplateDto } from '../types';

export const customersApi = {
  getSales: (id: string, params?: { from?: string; to?: string; page?: number; pageSize?: number }): Promise<AxiosResponse<CustomerSalesDto>> =>
    apiClient.get<CustomerSalesDto>(`/customers/${id}/ventas`, { params }),
  getAll: (params?: { activeOnly?: boolean; search?: string }): Promise<AxiosResponse<CustomerDto[]>> =>
    apiClient.get<CustomerDto[]>('/customers', { params }),
  create: (dto: CreateCustomerDto): Promise<AxiosResponse<CustomerDto>> =>
    apiClient.post<CustomerDto>('/customers', dto),
  update: (id: string, dto: UpdateCustomerDto): Promise<AxiosResponse<CustomerDto>> =>
    apiClient.put<CustomerDto>(`/customers/${id}`, dto),
  delete: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/customers/${id}`),
};

export const saleTipsApi = {
  get: (paymentId: string) => apiClient.get<SaleTipDto | null>(`/sale-tips/${paymentId}`),
  save: (paymentId: string, data: { amount: number; method: TipMethod }) =>
    apiClient.put<SaleTipDto>(`/sale-tips/${paymentId}`, data),
  remove: (paymentId: string) => apiClient.delete(`/sale-tips/${paymentId}`),
  report: (params: { from?: string; to?: string; method?: TipMethod; page?: number; pageSize?: number }) =>
    apiClient.get<SaleTipReportDto>('/sale-tips', { params }),
};

export const paymentMethodsApi = {
  getAll: (activeOnly = true): Promise<AxiosResponse<PaymentMethodConfigDto[]>> =>
    apiClient.get<PaymentMethodConfigDto[]>('/cash/metodos-pago', { params: { activeOnly } }),
  create: (dto: CreatePaymentMethodConfigDto): Promise<AxiosResponse<PaymentMethodConfigDto>> =>
    apiClient.post<PaymentMethodConfigDto>('/cash/metodos-pago', dto),
  update: (id: string, dto: UpdatePaymentMethodConfigDto): Promise<AxiosResponse<PaymentMethodConfigDto>> =>
    apiClient.put<PaymentMethodConfigDto>(`/cash/metodos-pago/${id}`, dto),
  remove: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/cash/metodos-pago/${id}`),
  getCardBanks: (activeOnly = true): Promise<AxiosResponse<CardBankDto[]>> =>
    apiClient.get<CardBankDto[]>('/cash/bancos-tarjeta', { params: { activeOnly } }),
  createCardBank: (dto: CreateCardBankDto): Promise<AxiosResponse<CardBankDto>> =>
    apiClient.post<CardBankDto>('/cash/bancos-tarjeta', dto),
  updateCardBank: (id: string, dto: UpdateCardBankDto): Promise<AxiosResponse<CardBankDto>> =>
    apiClient.put<CardBankDto>(`/cash/bancos-tarjeta/${id}`, dto),
  removeCardBank: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/cash/bancos-tarjeta/${id}`),
};

export const cashApi = {
  correctPaymentMethod: (id: string, data: CorrectPaymentMethodDto): Promise<AxiosResponse<boolean>> =>
    apiClient.post<boolean>(`/cash/pagos/${id}/corregir-medio`, data),
  getPaymentMethodCorrections: (id: string): Promise<AxiosResponse<PaymentMethodCorrectionDto[]>> =>
    apiClient.get<PaymentMethodCorrectionDto[]>(`/cash/pagos/${id}/correcciones-medio`),
  getRegisters: (activeOnly = true): Promise<AxiosResponse<CashRegisterDto[]>> =>
    apiClient.get<CashRegisterDto[]>('/cash/cajas', { params: { activeOnly } }),
  createRegister: (dto: CreateCashRegisterDto): Promise<AxiosResponse<CashRegisterDto>> =>
    apiClient.post<CashRegisterDto>('/cash/cajas', dto),
  updateRegister: (id: string, dto: UpdateCashRegisterDto): Promise<AxiosResponse<CashRegisterDto>> =>
    apiClient.put<CashRegisterDto>(`/cash/cajas/${id}`, dto),
  removeRegister: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/cash/cajas/${id}`),
  getActiveSession: (): Promise<AxiosResponse<CashSessionDto>> =>
    apiClient.get<CashSessionDto>('/cash/sesion-activa', { skipErrorLog: true } as AxiosRequestConfigWithSkipLog),
  getSessions: (params?: { from?: string; to?: string; pageSize?: number; openOnly?: boolean }): Promise<AxiosResponse<CashSessionDto[]>> =>
    apiClient.get<CashSessionDto[]>('/cash/sesiones', { params }),
  getSession: (id: string): Promise<AxiosResponse<CashSessionDto>> =>
    apiClient.get<CashSessionDto>(`/cash/sesiones/${id}`),
  openSession: (dto: OpenCashSessionDto): Promise<AxiosResponse<CashSessionDto>> =>
    apiClient.post<CashSessionDto>('/cash/abrir', dto),
  closeSession: (id: string, dto: CloseCashSessionDto): Promise<AxiosResponse<CashSessionDto>> =>
    apiClient.post<CashSessionDto>(`/cash/sesiones/${id}/cerrar`, dto),
  previewSeparation: (id: string, dto: SeparateCashSessionDto): Promise<AxiosResponse<CashSessionSeparationPreviewDto>> =>
    apiClient.post(`/cash/sesiones/${id}/separar/vista-previa`, dto),
  separateSession: (id: string, dto: SeparateCashSessionDto): Promise<AxiosResponse<CashSessionSeparationResultDto>> =>
    apiClient.post(`/cash/sesiones/${id}/separar`, dto),
  getSessionSeparations: (id: string): Promise<AxiosResponse<CashSessionSeparationRecordDto[]>> =>
    apiClient.get(`/cash/sesiones/${id}/separaciones`),
  getOrderPayments: (orderId: string): Promise<AxiosResponse<OrderPaymentDto[]>> =>
    apiClient.get<OrderPaymentDto[]>(`/cash/ordenes/${orderId}/pagos`),
  getThermalReceipt: (paymentId: string): Promise<AxiosResponse<ThermalReceiptDto>> =>
    apiClient.get<ThermalReceiptDto>(`/cash/pagos/${paymentId}/ticket-80mm`),
  payOrder: (orderId: string, dto: AddOrderPaymentDto): Promise<AxiosResponse<OrderPaymentDto>> =>
    apiClient.post<OrderPaymentDto>(`/cash/cobrar/${orderId}`, dto),
  getSalesPage: (params: { from?: string; to?: string; page: number; pageSize: number; cashRegisterId?: string; cashierId?: string; documentType?: string }, signal?: AbortSignal): Promise<AxiosResponse<import('../types').SalesPageDto>> =>
    apiClient.get('/cash/ventas/paged', { params, signal }),
  getSales: (params?: { from?: string; to?: string; pageSize?: number }): Promise<AxiosResponse<OrderPaymentDto[]>> =>
    apiClient.get<OrderPaymentDto[]>('/cash/ventas', { params }),
  getSalesProfitability: (params?: { from?: string; to?: string; cashRegisterId?: string }): Promise<AxiosResponse<SalesProfitabilityReportDto>> =>
    apiClient.get<SalesProfitabilityReportDto>('/cash/ventas/rentabilidad', { params }),
};

export const taxApi = {
  getTaxRates: (activeOnly = false): Promise<AxiosResponse<TaxRateDto[]>> =>
    apiClient.get<TaxRateDto[]>('/tax/tarifas', { params: { activeOnly } }),
  createTaxRate: (dto: UpsertTaxRateDto): Promise<AxiosResponse<TaxRateDto>> =>
    apiClient.post<TaxRateDto>('/tax/tarifas', dto),
  updateTaxRate: (id: string, dto: UpsertTaxRateDto): Promise<AxiosResponse<TaxRateDto>> =>
    apiClient.put<TaxRateDto>(`/tax/tarifas/${id}`, dto),
  deleteTaxRate: (id: string): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>(`/tax/tarifas/${id}`),
};

export const sriApi = {
  previewAnnulment: (id: string) =>
    apiClient.get<import('../types').InvoiceAnnulmentPreview>(`/sri/documentos/${id}/anulacion`),
  registerAnnulment: (id: string, dto: { requestId: string; sriAnnulmentConfirmed: boolean; reason: string; sriReference: string }) =>
    apiClient.post<import('../types').InvoiceAnnulmentAudit>(`/sri/documentos/${id}/anulacion`, dto),
  convertSaleNote: (paymentId: string, dto: { customerId: string; reason: string }): Promise<AxiosResponse<ElectronicDocumentDto>> =>
    apiClient.post(`/sri/documentos/facturar-nota/${paymentId}`, dto),
  getConfig: (): Promise<AxiosResponse<BranchTaxConfigDto>> =>
    apiClient.get<BranchTaxConfigDto>('/sri/config'),
  upsertConfig: (dto: BranchTaxConfigDto): Promise<AxiosResponse<BranchTaxConfigDto>> =>
    apiClient.put<BranchTaxConfigDto>('/sri/config', dto),

  getCertificateStatus: (): Promise<AxiosResponse<SriCertificateStatusDto>> =>
    apiClient.get<SriCertificateStatusDto>('/sri/certificado/estado'),
  uploadCertificate: (file: File, password: string): Promise<AxiosResponse<SriCertificateStatusDto>> => {
    const form = new FormData();
    form.append('archivo', file);
    form.append('contrasena', password);
    return apiClient.post<SriCertificateStatusDto>('/sri/certificado', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  deleteCertificate: (): Promise<AxiosResponse<void>> =>
    apiClient.delete<void>('/sri/certificado'),

  ping: (ambiente = '1'): Promise<AxiosResponse<{ success: boolean; ambiente: string; error?: string }>> =>
    apiClient.post('/sri/ping', null, { params: { ambiente } }),

  getSmtpConfig: (): Promise<AxiosResponse<SmtpConfigDto>> =>
    apiClient.get<SmtpConfigDto>('/sri/smtp'),
  upsertSmtpConfig: (dto: UpsertSmtpConfigDto): Promise<AxiosResponse<SmtpConfigDto>> =>
    apiClient.put<SmtpConfigDto>('/sri/smtp', dto),
  testSmtpConnection: (toEmail: string): Promise<AxiosResponse<{ success: boolean; message: string }>> =>
    apiClient.post('/sri/smtp/test', null, { params: { toEmail } }),

  getDocuments: (params?: { desde?: string; hasta?: string; estado?: string; pageSize?: number }): Promise<AxiosResponse<ElectronicDocumentDto[]>> =>
    apiClient.get<ElectronicDocumentDto[]>('/sri/documentos', { params }),
  getDocument: (id: string): Promise<AxiosResponse<ElectronicDocumentDto>> =>
    apiClient.get<ElectronicDocumentDto>(`/sri/documentos/${id}`),
  generateInvoice: (orderPaymentId: string, dto?: GenerateElectronicInvoiceDto): Promise<AxiosResponse<ElectronicDocumentDto>> =>
    apiClient.post<ElectronicDocumentDto>(`/sri/documentos/generar/${orderPaymentId}`, dto ?? {}),
  retryInvoice: (id: string): Promise<AxiosResponse<ElectronicDocumentDto>> =>
    apiClient.post<ElectronicDocumentDto>(`/sri/documentos/${id}/reintentar`),
  resendInvoiceEmail: (id: string): Promise<AxiosResponse<ElectronicDocumentDto>> =>
    apiClient.post<ElectronicDocumentDto>(`/sri/documentos/${id}/correo/reintentar`),
  downloadRide: (id: string): Promise<AxiosResponse<Blob>> =>
    apiClient.get<Blob>(`/sri/documentos/${id}/ride`, { responseType: 'blob' }),
  downloadXml: (id: string): Promise<AxiosResponse<Blob>> =>
    apiClient.get<Blob>(`/sri/documentos/${id}/xml`, { responseType: 'blob' }),
  downloadRespuestaSri: (id: string): Promise<AxiosResponse<Blob>> =>
    apiClient.get<Blob>(`/sri/documentos/${id}/respuesta-sri`, { responseType: 'blob' }),
  getRespuestaSriText: (id: string): Promise<AxiosResponse<string>> =>
    apiClient.get<string>(`/sri/documentos/${id}/respuesta-sri`, { responseType: 'text' }),

  getInvoiceTemplate: (): Promise<AxiosResponse<InvoiceTemplateDto>> =>
    apiClient.get<InvoiceTemplateDto>('/sri/invoice-template'),
  upsertInvoiceTemplate: (dto: InvoiceTemplateDto): Promise<AxiosResponse<InvoiceTemplateDto>> =>
    apiClient.put<InvoiceTemplateDto>('/sri/invoice-template', dto),
  previewInvoicePdf: (dto: InvoiceTemplateDto): Promise<AxiosResponse<Blob>> =>
    apiClient.post<Blob>('/sri/invoice-template/preview-pdf', dto, { responseType: 'blob' }),
};

export default apiClient;
