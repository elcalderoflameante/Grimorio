import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import EmployeeUniforms from '../../src/components/Employees/EmployeeUniforms';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';

dayjs.extend(utc);
dayjs.extend(timezone);
const query = new URLSearchParams(location.search);
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}><AuthContext.Provider value={{
    user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
    userPermissions: [], userRoles: [], login: () => {}, logout: () => {},
    hasPermission: permission => query.get('readonly') !== '1' || permission.endsWith('.View'),
  }}><App><main style={{ maxWidth: 1100, margin: 'auto', padding: 12 }}>
    <h2>Uniformes de Maria Checks</h2><EmployeeUniforms employeeId="staff" />
  </main></App></AuthContext.Provider></ConfigProvider>,
);
