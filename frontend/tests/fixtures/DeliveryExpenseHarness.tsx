import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import DeliveryControls from '../../src/components/POS/DeliveryControls';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import type { OrderDto } from '../../src/types';

dayjs.extend(utc); dayjs.extend(timezone);
const permissions = ['Finance.Expenses.Create', ...(location.search.includes('noview') ? [] : ['Billing.Cash.View'])];
const order = { id: 'delivery', number: 597, type: 'Delivery', status: 'Delivered', deliveryFee: 3, total: 26 } as OrderDto;
createRoot(document.getElementById('root')!).render(<ConfigProvider theme={grimorioAppTheme}>
  <AuthContext.Provider value={{ user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
    userPermissions: permissions, userRoles: ['Cajero'], login: () => {}, logout: () => {}, hasPermission: value => permissions.includes(value) }}>
    <App><DeliveryControls order={order} locked onChanged={() => { throw new Error('Expense must not change customer charge'); }} /></App>
  </AuthContext.Provider></ConfigProvider>);
