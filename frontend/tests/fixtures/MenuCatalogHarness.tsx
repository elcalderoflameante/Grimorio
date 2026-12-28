import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import MenuItemsList from '../../src/components/Menu/MenuItemsList';

const readonly = new URLSearchParams(location.search).has('readonly');
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}><AuthContext.Provider value={{ user: null, token: null,
    branchId: 'fixture', loading: false, mustChangePassword: false, userPermissions: [], userRoles: [],
    login: () => {}, logout: () => {}, hasPermission: code => !readonly || code.endsWith('.View') }}>
    <App><main style={{ padding: 16 }}><MenuItemsList /></main></App>
  </AuthContext.Provider></ConfigProvider>,
);
