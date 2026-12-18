// DTOs del backend
export interface UserDto {
  employeeId?: string | null;
  employeeName?: string | null;
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  hasKdsPin: boolean;
  roles: string[];
  roleDetails: UserRoleDto[];
}

export interface UserRoleDto {
  roleId: string;
  roleName: string;
}

export interface UserEmployeeOptionDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  identificationNumber: string;
  isActive: boolean;
  linkedUserId?: string | null;
}

export interface CreateUserDto {
  employeeId?: string | null;
  email: string;
  firstName: string;
  lastName: string;
  password: string;
}

export interface UpdateUserDto {
  employeeId?: string | null;
  firstName: string;
  lastName: string;
  isActive: boolean;
}

export interface RoleDto {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  permissions: string[];
  permissionDetails: RolePermissionDto[];
}

export interface RolePermissionDto {
  permissionId: string;
  permissionCode: string;
  permissionDescription: string;
}

export interface CreateRoleDto {
  name: string;
  description: string;
}

export interface UpdateRoleDto {
  name: string;
  description: string;
  isActive: boolean;
}

export interface PermissionDto {
  id: string;
  code: string;
  description: string;
  isActive: boolean;
}

export interface CreatePermissionDto {
  code: string;
  description: string;
}

export interface UpdatePermissionDto {
  description: string;
  isActive: boolean;
}

export const ContractType = {
  FullTime: 1,
  PartTime: 2,
  Temporary: 3,
  Seasonal: 4,
} as const;

export type ContractTypeValue = (typeof ContractType)[keyof typeof ContractType];

export const PayrollAdjustmentType = {
  Income: 1,
  Deduction: 2,
} as const;

export type PayrollAdjustmentTypeValue = (typeof PayrollAdjustmentType)[keyof typeof PayrollAdjustmentType];

export const PayrollAdjustmentCategory = {
  Overtime50: 1,
  Overtime100: 2,
  Bonus: 3,
  OtherIncome: 4,
  OtherDeduction: 5,
} as const;

export type PayrollAdjustmentCategoryValue = (typeof PayrollAdjustmentCategory)[keyof typeof PayrollAdjustmentCategory];

export interface EmployeeDto {
  userRoles?: string[];
  userId?: string | null;
  userEmail?: string | null;
  userIsActive?: boolean | null;
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  identificationNumber: string;
  positionId: string;
  positionName: string;
  hireDate: string;
  terminationDate?: string;
  isActive: boolean;
  contractType: ContractTypeValue;
  weeklyMinHours: number;
  weeklyMaxHours: number;
  baseSalary: number;
  bankAccount: string;
  decimoThirdMonthly: boolean;
  decimoFourthMonthly: boolean;
  reserveFundMonthly: boolean;
  freeDaysPerMonth: number;
  photo?: string;
  dateOfBirth?: string;
  civilStatus: string;
  sex: string;
  nationality: string;
  emergencyContactPerson: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
}

export interface CreateEmployeeDto {
  access?: EmployeeAccessDto;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  identificationNumber: string;
  positionId: string;
  hireDate: string;
  contractType: ContractTypeValue;
  weeklyMinHours: number;
  weeklyMaxHours: number;
  baseSalary: number;
  bankAccount: string;
  decimoThirdMonthly: boolean;
  decimoFourthMonthly: boolean;
  reserveFundMonthly: boolean;
  freeDaysPerMonth?: number;
  photo?: string;
  dateOfBirth?: string;
  civilStatus: string;
  sex: string;
  nationality: string;
  emergencyContactPerson: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
}

export interface UpdateEmployeeDto {
  access?: EmployeeAccessDto;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  identificationNumber: string;
  positionId: string;
  terminationDate?: string;
  isActive: boolean;
  contractType: ContractTypeValue;
  weeklyMinHours: number;
  weeklyMaxHours: number;
  baseSalary: number;
  bankAccount: string;
  decimoThirdMonthly: boolean;
  decimoFourthMonthly: boolean;
  reserveFundMonthly: boolean;
  freeDaysPerMonth: number;
  photo?: string;
  dateOfBirth?: string;
  civilStatus: string;
  sex: string;
  nationality: string;
  emergencyContactPerson: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
}

export interface EmployeeAccessDto {
  action: 'Create' | 'Link' | 'Reactivate' | 'Deactivate';
  userId?: string;
  email?: string;
  temporaryPassword?: string;
  roleIds?: string[];
}

export interface EmployeeAccessOptionsDto {
  roles: { roleId: string; roleName: string }[];
  users: UserDto[];
}

export interface PayrollConfigurationDto {
  id: string;
  branchId: string;
  iessEmployeeRate: number;
  iessEmployerRate: number;
  incomeTaxRate: number;
  overtimeRate50: number;
  overtimeRate100: number;
  decimoThirdRate: number;
  decimoFourthRate: number;
  reserveFundRate: number;
  monthlyHours: number;
}

export interface CreatePayrollConfigurationDto {
  iessEmployeeRate: number;
  iessEmployerRate: number;
  incomeTaxRate: number;
  overtimeRate50: number;
  overtimeRate100: number;
  decimoThirdRate: number;
  decimoFourthRate: number;
  reserveFundRate: number;
  monthlyHours: number;
}

export interface PayrollAdvanceDto {
  id: string;
  employeeId: string;
  date: string;
  payrollYear: number;
  payrollMonth: number;
  amount: number;
  method: string;
  notes?: string;
}

export interface CreatePayrollAdvanceDto {
  employeeId: string;
  date: string;
  payrollYear?: number;
  payrollMonth?: number;
  amount: number;
  method: string;
  notes?: string;
}

export interface EmployeeConsumptionDto {
  id: string;
  employeeId: string;
  date: string;
  payrollYear: number;
  payrollMonth: number;
  amount: number;
  notes?: string;
  paymentLineId?: string;
}

export interface CreateEmployeeConsumptionDto {
  employeeId: string;
  date: string;
  amount: number;
  notes?: string;
}

export interface PayrollAdjustmentDto {
  id: string;
  employeeId: string;
  date: string;
  type: PayrollAdjustmentTypeValue;
  category: PayrollAdjustmentCategoryValue;
  hours?: number | null;
  amount?: number | null;
  notes?: string;
}

export interface CreatePayrollAdjustmentDto {
  employeeId: string;
  date: string;
  type: PayrollAdjustmentTypeValue;
  category: PayrollAdjustmentCategoryValue;
  hours?: number | null;
  amount?: number | null;
  notes?: string;
}

export interface EmployeePayrollSummaryDto {
  employeeId: string;
  employeeName: string;
  positionName: string;
  bankAccount: string;
  baseSalary: number;
  iessEmployee: number;
  iessEmployer: number;
  incomeTax: number;
  decimoThird: number;
  decimoFourth: number;
  reserveFund: number;
  overtime50: number;
  overtime100: number;
  otherIncome: number;
  otherDeductions: number;
  advances: number;
  consumptions: number;
  totalIncome: number;
  totalDeductions: number;
  netPay: number;
}

export const PayrollRoleStatus = {
  Generated: 1,
  Authorized: 2,
  Paid: 3,
} as const;

export type PayrollRoleStatusValue = (typeof PayrollRoleStatus)[keyof typeof PayrollRoleStatus];

export interface PayrollRoleDto {
  id: string;
  employeeId: string;
  employeeName: string;
  year: number;
  month: number;
  status: PayrollRoleStatusValue;
  generatedAt: string;
  authorizedAt?: string;
  paidAt?: string;
  paymentReceiptFileName?: string;
  paymentReceiptContentType?: string;
  hasPaymentReceipt: boolean;
  totalIncome: number;
  totalDeductions: number;
  netPay: number;
}

export const PayrollRoleDetailType = {
  Income: 1,
  Deduction: 2,
} as const;

export type PayrollRoleDetailTypeValue = (typeof PayrollRoleDetailType)[keyof typeof PayrollRoleDetailType];

export interface PayrollRoleDetailDto {
  id: string;
  payrollRoleHeaderId: string;
  type: PayrollRoleDetailTypeValue;
  concept: string;
  amount: number;
  sortOrder: number;
  notes?: string;
}

export interface PayrollRoleFullDto {
  header: PayrollRoleDto;
  details: PayrollRoleDetailDto[];
}

export interface GeneratePayrollRolesResultDto {
  year: number;
  month: number;
  generatedCount: number;
  updatedCount: number;
}

export interface UpdatePayrollRoleStatusDto {
  status: PayrollRoleStatusValue;
}

export interface PositionDto {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
}

export interface CreatePositionDto {
  name: string;
  description: string;
}

export interface UpdatePositionDto {
  name: string;
  description: string;
  isActive: boolean;
}

export interface BranchDto {
  id: string;
  name: string;
  code: string;
  identificationNumber: string;
  address: string;
  phone: string;
  email: string;
  timeZoneId: string;
  logoUrl?: string;
  publicMenuEnabled: boolean;
  publicOrderingEnabled: boolean;
  webOrderingEnabled?: boolean;
  deliveryRates?: { maxKm: number; fee: number }[];
  isActive: boolean;
  latitude?: number;
  longitude?: number;
}

export interface UpdateBranchDto {
  name: string;
  code: string;
  identificationNumber: string;
  address: string;
  phone: string;
  email: string;
  timeZoneId: string;
  logoUrl?: string;
  publicMenuEnabled: boolean;
  publicOrderingEnabled: boolean;
  webOrderingEnabled?: boolean;
  deliveryRates?: { maxKm: number; fee: number }[];
  isActive: boolean;
  latitude?: number;
  longitude?: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  permissions: string[];
}

export interface PaginatedResult<T> {
  items: T[];
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

// ======================== Scheduling DTOs ========================

export interface WorkAreaDto {
  id: string;
  name: string;
  description?: string;
  color: string;
  displayOrder: number;
  branchId: string;
  workRoles?: WorkRoleDto[];
}

export interface CreateWorkAreaDto {
  name: string;
  description?: string;
  color: string;
  displayOrder: number;
  branchId: string;
}

export interface UpdateWorkAreaDto {
  id: string;
  name: string;
  description?: string;
  color: string;
  displayOrder: number;
}

export interface WorkRoleDto {
  id: string;
  name: string;
  description?: string;
  workAreaId: string;
  workAreaName?: string;
}

export interface CreateWorkRoleDto {
  name: string;
  description?: string;
  workAreaId: string;
}

export interface UpdateWorkRoleDto {
  id: string;
  name: string;
  description?: string;
  workAreaId: string;
}

export interface EmployeeWorkRoleDto {
  id: string;
  employeeId: string;
  employeeName?: string;
  workRoleId: string;
  workRoleName?: string;
  isPrimary: boolean;
  priority: number;
}

export interface AssignWorkRolesDto {
  employeeId: string;
  workRoleIds: string[];
}

export interface EmployeeAvailabilityDto {
  id: string;
  employeeId: string;
  unavailableDate: string; // ISO date string
  reason?: string;
}

export interface CreateEmployeeAvailabilityDto {
  employeeId: string;
  unavailableDate: string; // ISO date string
  reason?: string;
}

export interface ScheduleConfigurationDto {
  id: string;
  branchId: string;
  hoursPerDay: number;
  freeDayColor: string;
}

export interface ShiftAssignmentDto {
  roleSlot?: number | null;
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  workAreaId: string;
  workAreaName: string;
  workAreaColor: string;
  workRoleId: string;
  workRoleName: string;
  workedHours: number;
  notes?: string;
  isApproved: boolean;
  approvedBy?: string;
  approvedAt?: string;
}

export interface CreateShiftAssignmentDto {
  roleSlot?: number;
  employeeId: string;
  date: string;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  workAreaId: string;
  workRoleId: string;
  notes?: string;
}

export interface UpdateShiftAssignmentDto {
  id: string;
  employeeId: string;
  date: string;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  notes?: string;
}

export interface ShiftTemplateDto {
  id: string;
  branchId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  workAreaId: string;
  workAreaName: string;
  workAreaColor: string;
  workRoleId: string;
  workRoleName: string;
  requiredCount: number;
  notes?: string;
}

export interface ShiftTemplateImpactDto {
  shiftTemplateId: string;
  futureAssignmentsCount: number;
  firstAffectedDate?: string;
  lastAffectedDate?: string;
}

export interface CreateShiftTemplateDto {
  branchId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  workAreaId: string;
  workRoleId: string;
  requiredCount: number;
  notes?: string;
}
export interface ShiftGenerationResultDto {
  assignments: ShiftAssignmentDto[];
  warnings: ShiftGenerationWarningDto[];
  totalShiftsGenerated: number;
  totalShiftsNotCovered: number;
}

export interface ShiftGenerationWarningDto {
  date: string;
  dayOfWeek: number;
  workAreaName: string;
  workRoleName: string;
  requiredCount: number;
  assignedCount: number;
  reason: string;
}
export interface UpdateShiftTemplateDto {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  requiredCount: number;
  notes?: string;
}

// SpecialDateTemplate DTOs
export interface SpecialDateTemplateDto {
  id: string;
  specialDateId: string;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  workAreaId: string;
  workAreaName: string;
  workAreaColor: string;
  workRoleId: string;
  workRoleName: string;
  requiredCount: number;
  notes?: string;
}

export interface CreateSpecialDateTemplateDto {
  specialDateId: string;
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  workAreaId: string;
  workRoleId: string;
  requiredCount: number;
  notes?: string;
}

export interface UpdateSpecialDateTemplateDto {
  startTime: string;
  endTime: string;
  breakDuration?: string;
  lunchDuration?: string;
  workAreaId: string;
  workRoleId: string;
  requiredCount: number;
  notes?: string;
}

export interface CreateScheduleConfigurationDto {
  branchId: string;
  hoursPerDay?: number;
  freeDayColor: string;
}

export interface UpdateScheduleConfigurationDto {
  id: string;
  hoursPerDay: number;
  freeDayColor: string;
}

export interface SpecialDateDto {
  id: string;
  branchId: string;
  date: Date | string;
  name: string;
  description?: string;
}

export interface CreateSpecialDateDto {
  date: Date | string;
  name: string;
  description?: string;
}

export interface UpdateSpecialDateDto {
  date: Date | string;
  name: string;
  description?: string;
}

// ======================== POS - Table Service ========================

export type TableServiceRequestType = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 99;
export type TableServiceRequestStatus = 1 | 2 | 3 | 4 | 5;

export interface RestaurantTableDto {
  id: string;
  branchId: string;
  code: string;
  area?: string;
  capacity: number;
  publicToken: string;
  publicUrl: string;
  isActive: boolean;
  posX: number;
  posY: number;
  currentStatus: 'Free' | 'Draft' | 'Occupied';
  currentOrderId?: string;
  currentOrderWaiterName?: string;
  currentOrderStartedAt?: string;
  currentOrderTotal?: number;
  pendingPaymentTotal?: number;
}

export interface CreateRestaurantTableDto {
  code: string;
  area?: string;
  capacity: number;
}

export interface UpdateRestaurantTableDto {
  id?: string;
  code: string;
  area?: string;
  capacity: number;
  isActive: boolean;
}

export interface PublicTableInfoDto {
  tableId: string;
  code: string;
  area?: string;
  isActive: boolean;
  publicMenuEnabled: boolean;
  publicOrderingEnabled: boolean;
}

export interface TableServiceRequestDto {
  id: string;
  branchId: string;
  restaurantTableId: string;
  tableCode: string;
  tableArea?: string;
  type: TableServiceRequestType;
  customMessage?: string;
  status: TableServiceRequestStatus;
  requestedAt: string;
  takenAt?: string;
  completedAt?: string;
  takenByUserId?: string;
  takenByName?: string;
}

export interface PublicCreateTableServiceRequestDto {
  tableToken: string;
  type: TableServiceRequestType;
  customMessage?: string;
  clientFingerprint?: string;
}

export interface SetTableServiceRequestStatusDto {
  status: TableServiceRequestStatus;
}

export interface PublicRequestStatusDto {
  id: string;
  status: TableServiceRequestStatus;
}

export interface PublicActiveTableRequestDto {
  id: string;
  status: TableServiceRequestStatus;
}

export interface PublicMenuCategoryDto {
  id: string;
  name: string;
  description?: string;
  color?: string;
  order: number;
}

export interface PublicMenuItemModifierOptionDto {
  id: string;
  modifierGroupId: string;
  name: string;
  priceDelta: number;
  displayOrder: number;
  isAvailable: boolean;
}

export interface PublicMenuItemModifierGroupDto {
  id: string;
  menuItemId: string;
  name: string;
  minSelections: number;
  maxSelections: number;
  isRequired: boolean;
  allowDuplicates: boolean;
  displayOrder: number;
  options: PublicMenuItemModifierOptionDto[];
}

export interface PublicMenuItemDto {
  id: string;
  menuCategoryId: string;
  categoryName: string;
  categoryColor?: string;
  name: string;
  generalName: string;
  description?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  price: number;
  displayOrder: number;
  saleVisibility: MenuItemSaleVisibility;
  isAvailable: boolean;
  hasModifiers: boolean;
  modifierGroups: PublicMenuItemModifierGroupDto[];
}

export interface PublicTableMenuDto {
  categories: PublicMenuCategoryDto[];
  items: PublicMenuItemDto[];
  promotions: PromotionDto[];
}

export interface PublicCreateDraftOrderDto {
  tableToken: string;
  idempotencyKey: string;
  notes?: string;
  items: CreateOrderItemDto[];
}

export interface PublicDraftOrderResultDto {
  order: OrderDto;
  notification: TableServiceRequestDto;
  isNew: boolean;
}

// ======================== Inventory ========================

export type ArticleType = 'Ingredient' | 'FinishedProduct' | 'ElaboratedProduct' | 'Supply';
export type MovementType =
  | 'InitialInventory'
  | 'PurchaseEntry'
  | 'ManualEntry'
  | 'ManualExit'
  | 'Waste'
  | 'Spoilage'
  | 'SaleDeduction'
  | 'SaleRestoration'
  | 'TransferIn'
  | 'TransferOut'
  | 'PositiveAdjustment'
  | 'NegativeAdjustment'
  | 'ProductionInput'
  | 'ProductionOutput';

export interface MeasurementUnitDto {
  id: string;
  name: string;
  symbol: string;
}

export interface CreateMeasurementUnitDto {
  name: string;
  symbol: string;
}

export interface UnitConversionDto {
  id: string;
  originUnitId: string;
  originUnitName: string;
  originUnitSymbol: string;
  destinationUnitId: string;
  destinationUnitName: string;
  destinationUnitSymbol: string;
  factor: number;
}

export interface CreateUnitConversionDto {
  originUnitId: string;
  destinationUnitId: string;
  factor: number;
}

export interface InventoryCategoryDto {
  id: string;
  name: string;
  description?: string;
  color?: string;
  totalArticles: number;
}

export interface CreateInventoryCategoryDto {
  name: string;
  description?: string;
  color?: string;
}

export interface InventoryArticleDto {
  id: string;
  name: string;
  description?: string;
  internalCode?: string;
  type: ArticleType;
  categoryId: string;
  categoryName: string;
  categoryColor?: string;
  baseUnitId: string;
  baseUnitName: string;
  baseUnitSymbol: string;
  minStock: number;
  totalStock: number;
  stockAlertActive: boolean;
  allowNegativeStock?: boolean;
  lowStock: boolean;
  isActive: boolean;
}

export interface ArticleMenuUsageDto {
  menuItemId: string;
  menuItemName: string;
  isActive: boolean;
  usages: string[];
}

export interface CreateInventoryArticleDto {
  name: string;
  description?: string;
  internalCode?: string;
  type: ArticleType;
  categoryId: string;
  baseUnitId: string;
  minStock: number;
  stockAlertActive: boolean;
  allowNegativeStock?: boolean;
}

export interface UpdateInventoryArticleDto extends CreateInventoryArticleDto {
  isActive: boolean;
}

export interface WarehouseDto {
  id: string;
  name: string;
  description?: string;
  location?: string;
  isActive: boolean;
}

export interface CreateWarehouseDto {
  name: string;
  description?: string;
  location?: string;
}

export interface WarehouseStockDto {
  articleId: string;
  articleName: string;
  internalCode?: string;
  categoryName: string;
  categoryColor?: string;
  type: ArticleType;
  warehouseId: string;
  warehouseName: string;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  unitSymbol: string;
  minStock: number;
  lowStock: boolean;
  lastUpdatedAt: string;
}

export interface StockMovementDto {
  id: string;
  articleId: string;
  articleName: string;
  warehouseId: string;
  warehouseName: string;
  type: MovementType;
  quantity: number;
  unitSymbol: string;
  baseQuantity: number;
  stockBefore?: number | null;
  stockAfter?: number | null;
  baseUnitSymbol: string;
  unitCost?: number;
  totalCost?: number;
  reference?: string;
  notes?: string;
  movedAt: string;
}

export interface RegisterMovementDto {
  articleId: string;
  warehouseId: string;
  type: MovementType;
  quantity: number;
  unitId: string;
  unitCost?: number;
  reference?: string;
  notes?: string;
}

export interface InitialInventoryItemDto {
  articleId: string;
  warehouseId: string;
  quantity: number;
  unitId: string;
  unitCost?: number;
  notes?: string;
}

export interface RegisterInitialInventoryDto {
  items: InitialInventoryItemDto[];
}

export interface StockAlertDto {
  articleId: string;
  articleName: string;
  internalCode?: string;
  unitSymbol: string;
  currentStock: number;
  minStock: number;
}

export interface ProductionRecipeDto {
  id: string;
  outputArticleId: string;
  outputArticleName: string;
  outputQuantity: number;
  outputUnitId: string;
  outputUnitSymbol: string;
  notes?: string;
  isActive: boolean;
  accessLevel: ProductionRecipeAccessLevel;
  ingredients: ProductionRecipeIngredientDto[];
  preparationSteps: ProductionRecipePreparationStepDto[];
}

export interface ProductionRecipeIngredientDto {
  id: string;
  articleId: string;
  articleName: string;
  internalCode?: string;
  quantity: number;
  unitId: string;
  unitSymbol: string;
  baseUnitSymbol: string;
  notes?: string;
}

export interface UpsertProductionRecipeDto {
  outputArticleId: string;
  outputQuantity: number;
  outputUnitId: string;
  notes?: string;
  isActive: boolean;
  accessLevel: ProductionRecipeAccessLevel;
  ingredients: UpsertProductionRecipeIngredientDto[];
  preparationSteps: UpsertProductionRecipePreparationStepDto[];
}

export type ProductionRecipeAccessLevel = 'General' | 'Restricted';

export interface UpsertProductionRecipeIngredientDto {
  articleId: string;
  quantity: number;
  unitId: string;
  notes?: string;
}

export interface ProductionRecipePreparationStepDto {
  id: string;
  stepNumber: number;
  instructions: string;
  estimatedMinutes?: number;
  temperature?: string;
}

export interface UpsertProductionRecipePreparationStepDto {
  stepNumber: number;
  instructions: string;
  estimatedMinutes?: number;
  temperature?: string;
}

export interface ProductionOrderDto {
  id: string;
  number: string;
  productionRecipeId: string;
  outputArticleId: string;
  outputArticleName: string;
  sourceWarehouseId: string;
  sourceWarehouseName: string;
  destinationWarehouseId: string;
  destinationWarehouseName: string;
  outputQuantity: number;
  outputUnitId: string;
  outputUnitSymbol: string;
  outputBaseQuantity: number;
  outputBaseUnitSymbol: string;
  totalCost: number;
  unitCost: number;
  status: string;
  notes?: string;
  producedAt: string;
  ingredients: ProductionOrderIngredientDto[];
}

export interface ProductionOrderIngredientDto {
  articleId: string;
  articleName: string;
  quantity: number;
  unitSymbol: string;
  baseQuantity: number;
  baseUnitSymbol: string;
  unitCost: number;
  totalCost: number;
}

export interface RegisterProductionDto {
  productionRecipeId: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  outputQuantity: number;
  outputUnitId: string;
  notes?: string;
}

// ======================== Menu ========================

export interface MenuCategoryDto {
  id: string;
  name: string;
  description?: string;
  color?: string;
  order: number;
  isActive: boolean;
  totalItems: number;
  costCenterId?: string;
  costCenterName?: string;
}

export interface CreateMenuCategoryDto {
  name: string;
  description?: string;
  color?: string;
  order: number;
  costCenterId?: string;
}

export type MenuItemSaleVisibility = 'MenuAndPromotions' | 'PromotionsOnly' | 'ComponentsOnly' | 'RewardsOnly';

export interface MenuItemDto {
  showOnWebsite?: boolean;
  isCombo?: boolean;
  comboComponents?: MenuComboComponentDto[];
  id: string;
  menuCategoryId: string;
  categoryName: string;
  categoryColor?: string;
  name: string;
  generalName: string;
  description?: string;
  internalCode?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  price: number;
  displayOrder: number;
  isActive: boolean;
  availableForSale: boolean;
  saleVisibility: MenuItemSaleVisibility;
  totalIngredients: number;
  stationId?: string;
  stationName?: string;
  taxRateId?: string;
  taxRateName?: string;
  taxRatePercentage?: number;
  taxRateSriCode?: string;
  hasModifiers: boolean;
  modifierGroups: MenuItemModifierGroupDto[];
}

export interface MenuItemDetailDto extends MenuItemDto {
  recipe: RecipeIngredientDto[];
  preparation?: MenuItemPreparationDto;
}

export interface MenuItemAvailabilityComponentDto {
  recipeIngredientId?: string;
  articleId: string;
  articleName: string;
  requiredQuantity: number;
  requiredUnitSymbol: string;
  stockQuantity: number;
  stockUnitSymbol: string;
  availableServings: number;
  allowNegativeStock?: boolean;
}

export interface MenuItemAvailabilityDto {
  menuItemId: string;
  isTracked: boolean;
  isAvailable: boolean;
  availableQuantity?: number | null;
  unitLabel: string;
  limitingArticleName?: string;
  components: MenuItemAvailabilityComponentDto[];
}

export interface MenuItemProfitabilityIngredientDto {
  recipeIngredientId: string;
  articleId: string;
  articleName: string;
  internalCode?: string;
  quantity: number;
  unitId: string;
  unitSymbol: string;
  baseQuantity: number;
  baseUnitSymbol: string;
  averageUnitCost: number;
  lastUnitCost?: number;
  totalCost: number;
  costSharePercentage: number;
  hasCost: boolean;
  warning?: string;
}

export interface MenuItemProfitabilityDto {
  menuItemId: string;
  menuItemName: string;
  internalCode?: string;
  categoryName: string;
  categoryColor?: string;
  grossSalePrice: number;
  taxPercentage: number;
  netSalePrice: number;
  taxAmount: number;
  recipeCost: number;
  grossProfit: number;
  foodCostPercentage: number;
  grossMarginPercentage: number;
  status: string;
  statusLabel: string;
  costMethod: string;
  hasRecipe: boolean;
  hasMissingCosts: boolean;
  hasConversionWarnings: boolean;
  ingredients: MenuItemProfitabilityIngredientDto[];
}

export interface CreateMenuItemDto {
  showOnWebsite?: boolean;
  isCombo?: boolean;
  comboComponents?: { componentItemId: string; quantity: number; modifierSelections?: FixedComboModifier[]; selectableModifierGroupIds?: string[] }[];
  menuCategoryId: string;
  name: string;
  generalName: string;
  description?: string;
  internalCode?: string;
  imageUrl?: string;
  price: number;
  displayOrder: number;
  saleVisibility: MenuItemSaleVisibility;
  stationId?: string;
  taxRateId?: string;
}

export interface UpdateMenuItemDto extends CreateMenuItemDto {
  isActive: boolean;
  availableForSale: boolean;
}

export interface MenuComboComponentDto {
  selectableModifierGroupIds?: string[];
  modifierSelections?: FixedComboModifier[];
  componentItemId: string;
  quantity: number;
  name: string;
  generalName: string;
  stationId?: string;
  stationName?: string;
}

export interface FixedComboModifier {
  modifierOptionId: string;
  quantity: number;
}

export interface ModifierIngredient {
  articleId: string;
  unitId: string;
  quantity: number;
}

export interface ModifierQuantityRule {
  sourceOptionId: string;
  quantity: number;
}

export interface RecipeIngredientDto {
  id: string;
  type: 'Article' | 'SubRecipe';
  articleId?: string;
  articleName: string;
  internalCode?: string;
  subRecipeId?: string;
  subRecipeName?: string;
  unitId: string;
  unitName: string;
  unitSymbol: string;
  quantity: number;
  notes?: string;
}

export interface UpsertRecipeIngredientDto {
  type: 'Article' | 'SubRecipe';
  articleId?: string;
  subRecipeId?: string;
  unitId: string;
  quantity: number;
  notes?: string;
}

export interface SubRecipeDto {
  id: string;
  name: string;
  description?: string;
  outputQuantity: number;
  outputUnitId: string;
  outputUnitName: string;
  outputUnitSymbol: string;
  isActive: boolean;
  ingredients: SubRecipeIngredientDto[];
}

export interface SubRecipeIngredientDto {
  id: string;
  articleId: string;
  articleName: string;
  internalCode?: string;
  unitId: string;
  unitName: string;
  unitSymbol: string;
  quantity: number;
  notes?: string;
}

export interface UpsertSubRecipeDto {
  name: string;
  description?: string;
  outputQuantity: number;
  outputUnitId: string;
  isActive: boolean;
  ingredients: UpsertSubRecipeIngredientDto[];
}

export interface UpsertSubRecipeIngredientDto {
  articleId: string;
  unitId: string;
  quantity: number;
  notes?: string;
}

export interface MenuItemPreparationDto {
  id?: string;
  menuItemId: string;
  estimatedMinutes?: number;
  yield?: string;
  temperature?: string;
  presentation?: string;
  notes?: string;
  steps: MenuItemPreparationStepDto[];
}

export interface MenuItemPreparationStepDto {
  id?: string;
  stepNumber: number;
  instructions: string;
  estimatedMinutes?: number;
  temperature?: string;
  isCritical: boolean;
}

export interface UpsertMenuItemPreparationDto {
  estimatedMinutes?: number;
  yield?: string;
  temperature?: string;
  presentation?: string;
  notes?: string;
  steps: UpsertMenuItemPreparationStepDto[];
}

export interface UpsertMenuItemPreparationStepDto {
  id?: string;
  stepNumber: number;
  instructions: string;
  estimatedMinutes?: number;
  temperature?: string;
  isCritical: boolean;
}

export interface MenuItemModifierOptionDto {
  additionalIngredients?: ModifierIngredient[];
  id: string;
  modifierGroupId: string;
  name: string;
  articleId?: string;
  articleName?: string;
  unitId?: string;
  unitName?: string;
  unitSymbol?: string;
  quantity: number;
  priceDelta: number;
  displayOrder: number;
  isActive: boolean;
  isTracked: boolean;
  isAvailable: boolean;
  availableQuantity?: number | null;
}

export interface MenuItemModifierGroupDto {
  quantitySourceGroupId?: string;
  quantityRules?: ModifierQuantityRule[];
  id: string;
  menuItemId: string;
  name: string;
  minSelections: number;
  maxSelections: number;
  isRequired: boolean;
  allowDuplicates: boolean;
  displayOrder: number;
  isActive: boolean;
  options: MenuItemModifierOptionDto[];
}

export interface UpsertMenuItemModifierOptionDto {
  additionalIngredients?: ModifierIngredient[];
  id?: string;
  name: string;
  articleId?: string;
  unitId?: string;
  quantity: number;
  priceDelta: number;
  displayOrder: number;
  isActive: boolean;
}

export interface UpsertMenuItemModifierGroupDto {
  quantitySourceGroupId?: string;
  quantityRules?: ModifierQuantityRule[];
  id?: string;
  name: string;
  minSelections: number;
  maxSelections: number;
  isRequired: boolean;
  allowDuplicates: boolean;
  displayOrder: number;
  isActive: boolean;
  options: UpsertMenuItemModifierOptionDto[];
}

export interface ModifierSelectionDto {
  modifierGroupId: string;
  modifierOptionId: string;
  groupName: string;
  optionName: string;
  quantity: number;
  unitPriceDelta: number;
  totalPriceDelta: number;
}

export interface CreateModifierSelectionDto {
  modifierOptionId: string;
  quantity: number;
}

// ── POS ───────────────────────────────────────────────────────────────────

export type StationType = 'Kitchen' | 'Bar' | 'Beverages' | 'HotKitchen' | 'Fries';
export type OrderType = 'DineIn' | 'Takeout' | 'Delivery';
export type OrderStatus = 'Draft' | 'Confirmed' | 'InPreparation' | 'Ready' | 'Delivered' | 'Cancelled';
export type OrderItemStatus = 'Pending' | 'InPreparation' | 'Ready' | 'Cancelled';

export interface WorkStationDto {
  id: string;
  name: string;
  type: StationType;
  isActive: boolean;
}

export interface CreateWorkStationDto {
  name: string;
  type: StationType;
}

export interface UpdateWorkStationDto {
  name: string;
  type: StationType;
  isActive: boolean;
}

export interface OrderItemDto {
  correctionReason?: string;
  correctionDisposition?: string;
  replacementItemId?: string;
  preparationTasks?: OrderItemDto[];
  id: string;
  menuItemId: string;
  itemName: string;
  itemCode?: string;
  stationId?: string;
  stationName?: string;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  discountAmount: number;
  promotionId?: string;
  promotionName?: string;
  promotionGroupId?: string;
  promotionCashDiscountAmount?: number;
  promotionCardDiscountAmount?: number;
  taxRateId?: string;
  taxRateName?: string;
  taxRatePercentage?: number;
  taxAmount: number;
  totalPrice: number;
  notes?: string;
  status: OrderItemStatus;
  modifierSelections: ModifierSelectionDto[];
}

export interface OrderDto {
  deliveryFee?: number;
  deliveryTaxPercentage?: number;
  paidAmount?: number;
  pendingPaymentTotal?: number;
  paidAt?: string;
  id: string;
  number: number;
  type: OrderType;
  status: OrderStatus;
  tableId?: string;
  tableCode?: string;
  customerName?: string;
  deliveryAddress?: string;
  notes?: string;
  subtotal: number;
  discountTotal: number;
  taxableBase15: number;
  taxableBase0: number;
  taxableBaseExempt: number;
  iva15: number;
  ice: number;
  taxAmount: number;
  total: number;
  createdAt: string;
  confirmedAt?: string;
  deliveredAt?: string;
  totalItems: number;
  items: OrderItemDto[];
}

export interface ActiveOrderSummaryDto {
  id: string;
  number: number;
  type: OrderType;
  status: OrderStatus;
  tableCode?: string;
  customerName?: string;
  total: number;
  pendingPaymentTotal: number;
  createdAt: string;
  confirmedAt?: string;
  totalItems: number;
}

export interface CreateOrderItemDto {
  menuItemId: string;
  quantity: number;
  expectedUnitPrice?: number;
  promotionId?: string;
  notes?: string;
  modifierSelections?: CreateModifierSelectionDto[];
}

export interface CreateOrderDto {
  deliveryFee?: number;
  deliveryTaxRateId?: string;
  type: OrderType;
  tableId?: string;
  customerName?: string;
  deliveryAddress?: string;
  notes?: string;
  items: CreateOrderItemDto[];
}

export type PromotionType = 'Percentage' | 'FixedAmount' | 'FixedPrice' | 'BuyXPayY' | 'SecondUnitPercentage';
export type PromotionPaymentPolicy = 'AnyPayment' | 'CashTransferOnly' | 'CardAlternativePrice' | 'CardAlternativePercentage';

export interface PromotionDto {
  id: string;
  name: string;
  description?: string;
  type: PromotionType;
  isActive: boolean;
  startsOn?: string;
  endsOn?: string;
  startsAt?: string;
  endsAt?: string;
  daysOfWeekMask: number;
  discountPercent?: number;
  discountAmount?: number;
  fixedPrice?: number;
  paymentPolicy: PromotionPaymentPolicy;
  cardPrice?: number;
  cardDiscountPercent?: number;
  buyQuantity?: number;
  payQuantity?: number;
  priority: number;
  menuItemIds: string[];
  menuCategoryIds: string[];
  isCurrentlyActive: boolean;
}

export interface UpsertPromotionDto {
  name: string;
  description?: string;
  type: PromotionType;
  isActive: boolean;
  startsOn?: string;
  endsOn?: string;
  startsAt?: string;
  endsAt?: string;
  daysOfWeekMask: number;
  discountPercent?: number;
  discountAmount?: number;
  fixedPrice?: number;
  paymentPolicy: PromotionPaymentPolicy;
  cardPrice?: number;
  cardDiscountPercent?: number;
  buyQuantity?: number;
  payQuantity?: number;
  priority: number;
  menuItemIds: string[];
  menuCategoryIds: string[];
}

// ── Purchases ───────────────────────────────────────────────────────────────

export interface SupplierDto {
  id: string;
  name: string;
  taxId?: string;
  phone?: string;
  email?: string;
  address?: string;
  contactName?: string;
  isActive: boolean;
  totalPurchases: number;
}

export interface CreateSupplierDto {
  name: string;
  taxId?: string;
  phone?: string;
  email?: string;
  address?: string;
  contactName?: string;
}

export interface UpdateSupplierDto extends CreateSupplierDto {
  isActive: boolean;
}

export type PurchaseStatus = 'Registrada' | 'Anulada';
export type PurchaseItemCostTreatment = 'Inventory' | 'AllocateToInventory' | 'Expense';

export interface PurchaseItemDto {
  id: string;
  articleId?: string;
  articleName: string;
  internalCode?: string;
  supplierMainCode?: string;
  supplierAuxCode?: string;
  supplierDescription?: string;
  additionalDetail?: string;
  unitId?: string;
  unitSymbol: string;
  inventoryQuantity?: number;
  inventoryUnitId?: string;
  inventoryUnitSymbol?: string;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  discountAmount: number;
  taxRateId?: string;
  taxRateName?: string;
  taxRatePercentage?: number;
  taxAmount: number;
  totalPrice: number;
  costTreatment: PurchaseItemCostTreatment;
  allocatedCost: number;
  notes?: string;
}

export interface PurchaseDto {
  id: string;
  documentType: string;
  documentNumber?: string;
  documentDate: string;
  accessKey?: string;
  authorizationNumber?: string;
  authorizationDate?: string;
  environment?: string;
  emissionType?: string;
  supplierCommercialName?: string;
  supplierMatrixAddress?: string;
  supplierBranchAddress?: string;
  supplierSpecialTaxpayerNumber?: string;
  supplierObligatedAccounting?: boolean;
  paymentMethodSriCode?: string;
  paymentMethodName?: string;
  paymentAmount?: number;
  xmlFileUrl?: string;
  pdfFileUrl?: string;
  status: PurchaseStatus;
  supplierId?: string;
  supplierName?: string;
  notes?: string;
  destinationWarehouseId?: string;
  warehouseName?: string;
  subtotal: number;
  discountTotal: number;
  taxableBase15: number;
  taxableBase0: number;
  taxableBaseExempt: number;
  taxableBaseNotSubject: number;
  iva15: number;
  ice: number;
  irbpnr: number;
  tip: number;
  total: number;
  totalItems: number;
  items: PurchaseItemDto[];
}

export interface PurchaseItemInputDto {
  articleId?: string;
  unitId?: string;
  supplierMainCode?: string;
  supplierAuxCode?: string;
  supplierDescription?: string;
  additionalDetail?: string;
  quantity: number;
  inventoryQuantity?: number;
  inventoryUnitId?: string;
  unitPrice: number;
  discountPct: number;
  discountAmount?: number;
  taxRateId?: string;
  costTreatment: number;
  notes?: string;
}

export interface CreatePurchaseDto {
  documentType: number;
  documentNumber?: string;
  documentDate: string;
  accessKey?: string;
  authorizationNumber?: string;
  authorizationDate?: string;
  environment?: string;
  emissionType?: string;
  supplierCommercialName?: string;
  supplierMatrixAddress?: string;
  supplierBranchAddress?: string;
  supplierSpecialTaxpayerNumber?: string;
  supplierObligatedAccounting?: boolean;
  paymentMethodSriCode?: string;
  paymentMethodName?: string;
  paymentAmount?: number;
  ice?: number;
  irbpnr?: number;
  tip?: number;
  xmlFileUrl?: string;
  pdfFileUrl?: string;
  supplierId?: string;
  notes?: string;
  destinationWarehouseId?: string;
  items: PurchaseItemInputDto[];
}

export type UpdatePurchaseDto = CreatePurchaseDto;

export interface PurchaseAttachmentDto {
  fileUrl: string;
  fileName: string;
  contentType: string;
}

export interface PurchaseInvoiceImportItemDto {
  supplierMainCode?: string;
  supplierAuxCode?: string;
  supplierDescription: string;
  additionalDetail?: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  taxPercentage: number;
  taxAmount: number;
  totalPrice: number;
}

export interface PurchaseInvoiceImportDto {
  documentType: number;
  documentNumber?: string;
  documentDate?: string;
  accessKey?: string;
  authorizationNumber?: string;
  authorizationDate?: string;
  environment?: string;
  emissionType?: string;
  supplierTaxId?: string;
  supplierName?: string;
  supplierCommercialName?: string;
  supplierMatrixAddress?: string;
  supplierBranchAddress?: string;
  supplierSpecialTaxpayerNumber?: string;
  supplierObligatedAccounting?: boolean;
  paymentMethodSriCode?: string;
  paymentMethodName?: string;
  paymentAmount?: number;
  subtotal: number;
  discountTotal: number;
  taxableBase15: number;
  taxableBase0: number;
  taxableBaseExempt: number;
  taxableBaseNotSubject: number;
  iva15: number;
  ice: number;
  irbpnr: number;
  tip: number;
  total: number;
  xmlFileUrl?: string;
  items: PurchaseInvoiceImportItemDto[];
}

// -- Finance -----------------------------------------------------------------

export type ExpenseCategoryType = 'Fixed' | 'Variable' | 'Mixed';

export interface CostCenterDto {
  id: string;
  name: string;
  code?: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
}

export interface UpsertCostCenterDto {
  name: string;
  code?: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
}

export interface ExpenseCategoryDto {
  id: string;
  name: string;
  description?: string;
  type: ExpenseCategoryType;
  displayOrder: number;
  isActive: boolean;
}

export interface UpsertExpenseCategoryDto {
  name: string;
  description?: string;
  type: ExpenseCategoryType;
  displayOrder: number;
  isActive: boolean;
}

export type ExpenseStatus = 'Registered' | 'Cancelled';

export interface ExpenseDto {
  deliveryOrderNumber?: number;
  deliveryOrderId?: string;
  id: string;
  expenseDate: string;
  costCenterId: string;
  costCenterName: string;
  expenseCategoryId: string;
  expenseCategoryName: string;
  expenseCategoryType: ExpenseCategoryType;
  paymentMethodConfigId?: string;
  paymentMethodName?: string;
  paymentMethodColor?: string;
  isCashPayment: boolean;
  cashSessionId?: string;
  cashRegisterName?: string;
  cashRegisterCode?: string;
  supplierName?: string;
  documentNumber?: string;
  amount: number;
  notes?: string;
  status: ExpenseStatus;
  registeredAt: string;
  registeredByName: string;
  cancelledAt?: string;
  cancelledByName?: string;
  cancellationReason?: string;
}

export interface CreateExpenseDto {
  deliveryOrderId?: string;
  expenseDate: string;
  costCenterId: string;
  expenseCategoryId: string;
  paymentMethodConfigId?: string;
  cashSessionId?: string;
  supplierName?: string;
  documentNumber?: string;
  amount: number;
  notes?: string;
}

export interface ExpenseReportGroupDto {
  id?: string;
  name: string;
  type?: ExpenseCategoryType;
  total: number;
  count: number;
  percentage: number;
}

export interface ExpenseReportDto {
  fromUtc?: string;
  toUtc?: string;
  totalExpenses: number;
  totalCount: number;
  fixedTotal: number;
  variableTotal: number;
  mixedTotal: number;
  byCostCenter: ExpenseReportGroupDto[];
  byCategory: ExpenseReportGroupDto[];
  byType: ExpenseReportGroupDto[];
}

export interface IncomeStatementLineDto {
  key: string;
  label: string;
  amount: number;
  percentageOfNetSales: number;
  isSubtotal: boolean;
}

export interface IncomeStatementDto {
  fromUtc?: string;
  toUtc?: string;
  grossSales: number;
  netSales: number;
  taxAmount: number;
  foodCost: number;
  grossProfit: number;
  grossMarginPercentage: number;
  operatingExpenses: number;
  operatingProfit: number;
  operatingMarginPercentage: number;
  foodCostPercentage: number;
  totalOrders: number;
  expenseCount: number;
  missingCostLines: number;
  conversionWarningLines: number;
  lines: IncomeStatementLineDto[];
  expensesByCostCenter: ExpenseReportGroupDto[];
  expensesByCategory: ExpenseReportGroupDto[];
}


// ── Billing: Clientes ─────────────────────────────────────────────────────────

export interface CustomerDto {
  id: string;
  name: string;
  taxId?: string;
  taxIdType: 'Cedula' | 'Ruc' | 'Passport' | 'FinalConsumer';
  address?: string;
  phone?: string;
  email?: string;
  isActive: boolean;
}

export interface CustomerSalesDto {
  totalCount: number;
  totalAmount: number;
  items: OrderPaymentDto[];
}

export interface CreateCustomerDto {
  name: string;
  taxId?: string;
  taxIdType: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface UpdateCustomerDto extends CreateCustomerDto {
  isActive: boolean;
}

// ── Billing: Métodos de pago ──────────────────────────────────────────────────

export interface PaymentMethodConfigDto {
  id: string;
  name: string;
  color: string;
  isCash: boolean;
  isCard: boolean;
  purpose: 'Standard' | 'EmployeePayrollDeduction';
  isActive: boolean;
  sortOrder: number;
}

export interface CreatePaymentMethodConfigDto {
  name: string;
  color: string;
  isCash: boolean;
  isCard: boolean;
  purpose: 'Standard' | 'EmployeePayrollDeduction';
  sortOrder: number;
}

export interface UpdatePaymentMethodConfigDto {
  name: string;
  color: string;
  isCash: boolean;
  isCard: boolean;
  purpose: 'Standard' | 'EmployeePayrollDeduction';
  isActive: boolean;
  sortOrder: number;
}

export interface CardBankDto {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

export interface CreateCardBankDto {
  name: string;
  sortOrder: number;
}

export interface UpdateCardBankDto {
  name: string;
  isActive: boolean;
  sortOrder: number;
}

// ── Billing: Caja ─────────────────────────────────────────────────────────────

export interface PaymentMethodTotalDto {
  methodId: string;
  methodName: string;
  methodColor: string;
  isCash: boolean;
  total: number;
}

export interface CashRegisterDto {
  id: string;
  name: string;
  code: string;
  description?: string;
  isActive: boolean;
  hasOpenSession: boolean;
}

export interface CreateCashRegisterDto {
  name: string;
  code: string;
  description?: string;
}

export interface UpdateCashRegisterDto {
  name: string;
  code: string;
  description?: string;
  isActive: boolean;
}

export interface CashSessionDto {
  id: string;
  cashRegisterId: string;
  cashRegisterName: string;
  cashRegisterCode: string;
  openedByName: string;
  openingBalance: number;
  openedAt: string;
  closedAt?: string;
  closedByName?: string;
  actualCash?: number;
  closeNotes?: string;
  status: 'Open' | 'Closed';
  totals: PaymentMethodTotalDto[];
  totalCash: number;   // computed by backend: sum of isCash totals
  totalSales: number;
  totalOrders: number;
  totalExpenses: number;
  totalCashExpenses: number;
  expectedCash: number;
  cashDifference?: number;
}

export interface OpenCashSessionDto {
  cashRegisterId: string;
  openingBalance: number;
}

export interface CloseCashSessionDto {
  actualCash: number;
  notes?: string;
}

// ── Billing: Cobro ────────────────────────────────────────────────────────────

export interface PaymentLineDto {
  updatedAt?: string | null;
  id: string;
  methodId: string;
  methodName: string;
  methodColor: string;
  isCash: boolean;
  isCard: boolean;
  amountTendered: number;
  change: number;
  netAmount: number;
  cardPaymentType?: 'Credit' | 'Debit';
  cardBankId?: string;
  cardBankName?: string;
  cardBrand?: string;
  authorizationNumber?: string;
  employeeId?: string;
  employeeName?: string;
}

export interface SalesPageDto {
  totalCount: number;
  totalAmount: number;
  items: OrderPaymentDto[];
  methodTotals: { methodId: string; name: string; color: string; total: number }[];
  cashiers: { id: string; label: string }[];
  registers: { id: string; label: string }[];
}

export interface OrderPaymentDto {
  deliveryFee?: number;
  cashSessionStatus?: 'Open' | 'Closed';
  noteConvertedAt?: string;
  noteConversionReason?: string;
  id: string;
  orderId: string;
  cashSessionId?: string;
  cashRegisterId?: string;
  cashRegisterName?: string;
  cashRegisterCode?: string;
  cashierName?: string;
  orderNumber: number;
  orderType?: string;
  customerId?: string;
  customerName?: string;
  customerTaxId?: string;
  tableCode?: string;
  documentType: 'NotaDeVenta' | 'Factura';
  orderAmount: number;
  paidAt: string;
  lines: PaymentLineDto[];
  items: OrderPaymentItemDto[];
  electronicDocumentId?: string;
  electronicDocumentNumber?: string;
  electronicDocumentStatus?: string;
}

export interface OrderPaymentItemDto {
  id: string;
  orderItemId: string;
  itemName: string;
  modifierSelections?: ModifierSelectionDto[];
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface ThermalReceiptDto {
  paymentId: string;
  orderId: string;
  documentType: 'NotaDeVenta' | 'Factura';
  orderNumber: number;
  orderType?: string;
  tableCode?: string;
  paidAt: string;
  cashRegisterName?: string;
  cashRegisterCode?: string;
  cashierName?: string;
  issuer: ThermalReceiptIssuerDto;
  customer: ThermalReceiptCustomerDto;
  items: ThermalReceiptItemDto[];
  payments: PaymentLineDto[];
  totals: ThermalReceiptTotalsDto;
  electronicDocument?: ThermalReceiptElectronicDocumentDto;
}

export interface ThermalReceiptIssuerDto {
  businessName: string;
  tradeName?: string;
  ruc: string;
  address: string;
  phone?: string;
  email?: string;
  establishmentCode: string;
  emissionPoint: string;
  environment: string;
  accountingRequired: boolean;
}

export interface ThermalReceiptCustomerDto {
  name: string;
  taxId?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface ThermalReceiptItemDto {
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface OrderPrebillDto {
  orderId: string;
  orderNumber: number;
  tableCode?: string;
  waiterName?: string;
  printedAt: string;
  issuer: ThermalReceiptIssuerDto;
  customer?: ThermalReceiptCustomerDto | null;
  items: (ThermalReceiptItemDto & { modifierSelections: ModifierSelectionDto[] })[];
  subtotal: number;
  discount: number;
  subtotalWithoutTax: number;
  discountWithoutTax: number;
  tax: number;
  total: number;
  paidAmount: number;
  pendingAmount: number;
}

export interface ThermalReceiptTotalsDto {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  tendered: number;
  change: number;
}

export interface ThermalReceiptElectronicDocumentDto {
  id: string;
  number: string;
  status: string;
  authorizationNumber?: string;
  authorizedAt?: string;
  accessKey: string;
}

export interface SalesProfitabilityItemDto {
  menuItemId: string;
  menuItemName: string;
  internalCode?: string;
  categoryName: string;
  costCenterId?: string;
  costCenterName?: string;
  quantity: number;
  grossSales: number;
  netSales: number;
  taxAmount: number;
  unitRecipeCost: number;
  totalFoodCost: number;
  grossProfit: number;
  foodCostPercentage: number;
  grossMarginPercentage: number;
  hasMissingCosts: boolean;
  hasConversionWarnings: boolean;
}

export interface SalesProfitabilityBreakdownDto extends SalesProfitabilityItemDto {
  rowKey: string;
  saleKind: 'Regular' | 'Promotion' | 'Unclassified' | 'Delivery';
  promotionId?: string;
  promotionName?: string;
  pairEquivalents?: number | null;
  discountAmount: number;
  totalOrders: number;
  hasEstimatedQuantities: boolean;
}

export interface SalesProfitabilityCashRegisterDto {
  cashRegisterId?: string;
  cashRegisterName: string;
  grossSales: number;
  netSales: number;
  foodCost: number;
  grossProfit: number;
  foodCostPercentage: number;
  totalOrders: number;
}

export interface SalesProfitabilityReportDto {
  fromUtc?: string;
  toUtc?: string;
  cashRegisterId?: string;
  cashRegisterName?: string;
  grossSales: number;
  netSales: number;
  taxAmount: number;
  foodCost: number;
  grossProfit: number;
  foodCostPercentage: number;
  grossMarginPercentage: number;
  totalOrders: number;
  totalItems: number;
  missingCostLines: number;
  conversionWarningLines: number;
  items: SalesProfitabilityItemDto[];
  salesBreakdown?: SalesProfitabilityBreakdownDto[];
  promotions?: SalesProfitabilityBreakdownDto[];
  cashRegisters: SalesProfitabilityCashRegisterDto[];
}

export interface CostCenterProfitabilityDto {
  costCenterId?: string;
  costCenterName: string;
  grossSales: number;
  netSales: number;
  foodCost: number;
  grossProfit: number;
  operatingExpenses: number;
  operatingProfit: number;
  foodCostPercentage: number;
  grossMarginPercentage: number;
  operatingMarginPercentage: number;
  totalOrders: number;
  totalItems: number;
  missingCostLines: number;
  conversionWarningLines: number;
}

export interface CostCenterProfitabilityReportDto {
  fromUtc?: string;
  toUtc?: string;
  grossSales: number;
  netSales: number;
  foodCost: number;
  grossProfit: number;
  operatingExpenses: number;
  operatingProfit: number;
  foodCostPercentage: number;
  grossMarginPercentage: number;
  operatingMarginPercentage: number;
  totalOrders: number;
  totalItems: number;
  missingCostLines: number;
  conversionWarningLines: number;
  centers: CostCenterProfitabilityDto[];
}

export interface AddPaymentLineDto {
  methodId: string;
  amountTendered: number;
  cardPaymentType?: 'Credit' | 'Debit';
  cardBankId?: string;
  cardBrand?: string;
  authorizationNumber?: string;
  employeeId?: string;
}

export interface AddOrderPaymentDto {
  deliveryFee?: number;
  deliveryOnly?: boolean;
  loyaltyMemberId?: string;
  idempotencyKey: string;
  orderAmount: number;
  documentType: string;
  customerId?: string;
  cashSessionId?: string;
  lines: AddPaymentLineDto[];
  items: AddOrderPaymentItemDto[];
}

export interface AddOrderPaymentItemDto {
  orderItemId: string;
  quantity: number;
}

// ── Billing: IVA y configuración fiscal ──────────────────────────────────────

export interface TaxRateDto {
  id: string;
  name: string;
  percentage: number;
  sriCode: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface UpsertTaxRateDto {
  name: string;
  percentage: number;
  sriCode: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface BranchTaxConfigDto {
  id?: string;
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  direccion: string;
  codigoEstablecimiento: string;
  puntoEmision: string;
  ambiente: string;
  contribuyenteEspecial?: string;
  obligadoContabilidad?: boolean;
  secuencial?: number;
}

export interface SmtpConfigDto {
  host: string;
  port: number;
  username: string;
  fromEmail: string;
  fromName: string;
  enableSsl: boolean;
  isActive: boolean;
  hasPassword: boolean;
}

export interface UpsertSmtpConfigDto {
  host: string;
  port: number;
  username: string;
  password?: string;
  fromEmail: string;
  fromName: string;
  enableSsl: boolean;
  isActive: boolean;
}

export interface SriCertificateStatusDto {
  hasCertificate: boolean;
  fileName?: string;
  expiresAt?: string;
  isExpired?: boolean;
  uploadedAt?: string;
}

export interface ElectronicDocumentDto {
  annulment?: InvoiceAnnulmentAudit;
  id: string;
  orderPaymentId: string;
  orderId: string;
  orderNumber: number;
  claveAcceso: string;
  numeroFactura: string;
  secuencial: number;
  environment: string;
  status: string;
  totalSinImpuestos: number;
  totalDescuento: number;
  totalIva: number;
  importeTotal: number;
  numeroAutorizacion?: string;
  fechaAutorizacion?: string;
  errorMessage?: string;
  sentAt?: string;
  retryCount: number;
  createdAt: string;
  emissionDate: string;
  originalEmissionDate: string;
  isContingencyEmission: boolean;
  contingencyReason?: string;
  contingencyUserName?: string;
  hasRide: boolean;
  hasXml: boolean;
  hasXmlResponse: boolean;
  emailStatus: 'Unknown' | 'Pending' | 'Sent' | 'Failed' | 'Skipped';
  emailRecipient?: string;
  emailSentAt?: string;
  emailErrorMessage?: string;
  emailRetryCount: number;
}

export interface InvoiceAnnulmentPreview {
  amount: number;
  cashSessionId: string;
  cashRegisterName: string;
  stockMovementCount: number;
  methods: { name: string; amount: number }[];
}

export interface InvoiceAnnulmentAudit extends InvoiceAnnulmentPreview {
  requestId: string;
  annulledAt: string;
  actorUserId: string;
  actorName: string;
  reason: string;
  sriReference: string;
}

export interface GenerateElectronicInvoiceDto {
  emissionDate?: string;
  contingencyReason?: string;
}

// ── Invoice Template ──────────────────────────────────────────────────────────

export type PdfBlockType = 'header' | 'customer' | 'items' | 'payments' | 'totals' | 'footer';
export type EmailBlockType = 'header' | 'greeting' | 'message' | 'invoice_summary' | 'legal_note' | 'footer';

export interface PdfBlock {
  id: string;
  type: PdfBlockType;
  visible: boolean;
  label: string;
  // header
  primaryColor: string;
  showLogo: boolean;
  // customer
  showEmail: boolean;
  showPhone: boolean;
  showAddress: boolean;
  // items
  showAuxCode: boolean;
  showDiscount: boolean;
  // totals
  showZeroLines: boolean;
  // footer
  customText?: string;
}

export interface EmailBlock {
  id: string;
  type: EmailBlockType;
  visible: boolean;
  label: string;
  // header
  bgColor: string;
  title?: string;
  subtitle?: string;
  // text
  text?: string;
}

export interface InvoiceTemplateDto {
  logoBase64?: string;
  primaryColor: string;
  accentColor: string;
  pdfBlocks: PdfBlock[];
  emailSubject: string;
  emailBlocks: EmailBlock[];
}
