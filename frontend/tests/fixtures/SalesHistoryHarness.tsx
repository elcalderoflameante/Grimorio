import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import SalesHistory from '../../src/components/Billing/SalesHistory';

dayjs.extend(utc);
dayjs.extend(timezone);
localStorage.setItem('branchTimeZoneId', 'America/Guayaquil');
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}><AuthContext.Provider value={{
    user: null, token: null, branchId: null, loading: false, mustChangePassword: false,
    userPermissions: [], userRoles: [], login: () => {}, logout: () => {}, hasPermission: () => false,
  }}><App><SalesHistory /></App></AuthContext.Provider></ConfigProvider>,
);
