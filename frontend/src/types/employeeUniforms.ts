export type UniformUsage = 'New' | 'Used';
export type UniformCondition = 'Excellent' | 'Good' | 'Fair' | 'Poor';
export interface UniformItemInput {
  garment: string; size?: string; quantity: number; usageState: UniformUsage;
  condition: UniformCondition; requiresReturn: boolean; notes?: string;
}
export interface UniformDeliveryInput { requestId: string; deliveryDate: string; notes?: string; items: UniformItemInput[] }
export interface UniformReturnInput {
  requestId: string; returnDate: string; quantity: number; usageState: UniformUsage; condition: UniformCondition; notes?: string;
}
export interface UniformReturn extends UniformReturnInput { id: string; registeredAt: string; receivedByName: string }
export interface UniformItem extends UniformItemInput {
  id: string; returnedQuantity: number; remainingQuantity: number; returns: UniformReturn[];
}
export interface UniformDelivery {
  id: string; requestId: string; deliveryDate: string; registeredAt: string; employeeName: string;
  employeeIdentification: string; deliveredByName: string; notes?: string;
  cancelledAt?: string; cancelledByName?: string; cancellationReason?: string; items: UniformItem[];
}
export interface EmployeeUniformHistory {
  employeeId: string; employeeName: string; employeeIsActive: boolean; branchName: string;
  deliveredQuantity: number; returnedQuantity: number; inPossessionQuantity: number; pendingReturnQuantity: number;
  deliveries: UniformDelivery[];
}
export const UNIFORM_USAGE_LABELS: Record<UniformUsage, string> = { New: 'Nuevo', Used: 'Usado' };
export const UNIFORM_CONDITION_LABELS: Record<UniformCondition, string> = {
  Excellent: 'Excelente', Good: 'Buena', Fair: 'Regular', Poor: 'Deteriorada',
};
