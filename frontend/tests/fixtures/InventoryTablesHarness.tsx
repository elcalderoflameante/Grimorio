import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import ArticlesList from '../../src/components/Inventory/ArticlesList';
import CurrentStock from '../../src/components/Inventory/CurrentStock';
import StockMovements from '../../src/components/Inventory/StockMovements';

dayjs.extend(utc);
dayjs.extend(timezone);
const view = new URLSearchParams(location.search).get('view');
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}>
    <AuthContext.Provider value={{
      user: null, token: null, branchId: null, loading: false, mustChangePassword: false,
      userPermissions: [], userRoles: [], login: () => {}, logout: () => {}, hasPermission: () => true,
    }}>
      <App>{view === 'stock' ? <CurrentStock /> : view === 'movements' ? <StockMovements /> : <ArticlesList />}</App>
    </AuthContext.Provider>
  </ConfigProvider>,
);
