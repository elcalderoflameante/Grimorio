import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import EmployeeDetail from '../../src/components/Employees/EmployeeDetail';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';

dayjs.extend(utc);
dayjs.extend(timezone);
const query = new URLSearchParams(location.search);
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}><AuthContext.Provider value={{
    user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
    userPermissions: [], userRoles: [], login: () => {}, logout: () => {},
    hasPermission: permission => query.get('manage') !== '0' || !permission.startsWith('Admin.Users.'),
  }}><App><EmployeeDetail employeeId={query.has('new') ? null : 'staff'}
    onSaved={() => { document.body.dataset.saved = 'yes'; }} onCancel={() => {}} /></App></AuthContext.Provider></ConfigProvider>,
);
