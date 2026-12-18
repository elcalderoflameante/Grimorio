import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import { AuthContext } from '../../src/context/auth-context';
import ElectronicInvoices from '../../src/components/Billing/ElectronicInvoices';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';

const admin = new URLSearchParams(location.search).get('role') !== 'cashier';
createRoot(document.getElementById('root')!).render(
  <AuthContext.Provider value={{ user: null, token: 'fixture', branchId: 'branch', loading: false,
    mustChangePassword: false, userPermissions: [], userRoles: admin ? ['Administrador'] : ['Cajero'],
    login: () => {}, logout: () => {}, hasPermission: () => true }}>
    <ConfigProvider theme={grimorioAppTheme}><App><ElectronicInvoices /></App></ConfigProvider>
  </AuthContext.Provider>,
);
