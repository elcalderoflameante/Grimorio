import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import UserList from '../../src/components/Users/UserList';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';

const readonly = new URLSearchParams(location.search).has('readonly');
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}><AuthContext.Provider value={{
    user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
    userPermissions: [], userRoles: [], login: () => {}, logout: () => {},
    hasPermission: permission => !readonly || permission.endsWith('.View'),
  }}><App><UserList /></App></AuthContext.Provider></ConfigProvider>,
);
