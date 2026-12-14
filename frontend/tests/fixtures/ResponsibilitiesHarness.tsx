import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import ResponsibilitiesModule from '../../src/components/Operations/ResponsibilitiesModule';

dayjs.extend(utc);
dayjs.extend(timezone);
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}>
    <AuthContext.Provider value={{
      user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
      userPermissions: [], userRoles: [], login: () => {}, logout: () => {}, hasPermission: () => true,
    }}>
      <App><ResponsibilitiesModule /></App>
    </AuthContext.Provider>
  </ConfigProvider>,
);
