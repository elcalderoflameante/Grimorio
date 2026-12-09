import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import TablesMap from '../../src/components/POS/TablesMap';
import TableOrderView from '../../src/components/POS/TableOrderView';

dayjs.extend(utc);
dayjs.extend(timezone);
const map = new URLSearchParams(location.search).get('view') === 'map';
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}>
    <AuthContext.Provider value={{
      user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
      userPermissions: [], userRoles: [], login: () => {}, logout: () => {}, hasPermission: () => true,
    }}>
      <App>{map
        ? <TablesMap branchId="fixture" onSelectTable={table => { document.body.dataset.selectedTable = table.id; }} />
        : <TableOrderView orderId="fixture" branchId="fixture" onClose={() => {}} onTableUpdated={() => {}} />}
      </App>
    </AuthContext.Provider>
  </ConfigProvider>,
);
