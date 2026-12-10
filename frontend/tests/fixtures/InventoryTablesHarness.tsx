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
import StaffInventoryCounts from '../../src/components/Inventory/StaffInventoryCounts';
import InventoryReconciliation from '../../src/components/Inventory/InventoryReconciliation';
import Production from '../../src/components/Inventory/Production';
import UnitsList from '../../src/components/Inventory/UnitsList';
import CategoriesList from '../../src/components/Inventory/CategoriesList';
import WarehousesList from '../../src/components/Inventory/WarehousesList';

dayjs.extend(utc);
dayjs.extend(timezone);
const view = new URLSearchParams(location.search).get('view');
const readonly = new URLSearchParams(location.search).has('readonly');
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}>
    <AuthContext.Provider value={{
      user: null, token: null, branchId: null, loading: false, mustChangePassword: false,
      userPermissions: [], userRoles: readonly ? [] : ['Administrador'], login: () => {}, logout: () => {}, hasPermission: permission => !readonly || permission.endsWith('.View'),
    }}>
      <App>{view === 'stock' ? <CurrentStock /> : view === 'movements' ? <StockMovements />
        : view === 'counts' ? <StaffInventoryCounts /> : view === 'reconciliation' ? <InventoryReconciliation />
        : view === 'production' ? <Production /> : view === 'units' ? <UnitsList />
        : view === 'categories' ? <CategoriesList /> : view === 'warehouses' ? <WarehousesList /> : <ArticlesList />}</App>
    </AuthContext.Provider>
  </ConfigProvider>,
);
