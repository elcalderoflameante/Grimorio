import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import { posApi } from '../../src/services/api';
import TakeOrder from '../../src/components/POS/TakeOrder';
import TableOrderView from '../../src/components/POS/TableOrderView';
import type { RestaurantTableDto } from '../../src/types';

const confirmed = new URLSearchParams(location.search).has('confirmed');
const order = confirmed ? undefined : (await posApi.getOrden('fixture')).data;
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}>
    <AuthContext.Provider value={{ user: null, token: null, branchId: 'fixture', loading: false,
      mustChangePassword: false, userPermissions: [], userRoles: [], login: () => {}, logout: () => {}, hasPermission: () => true }}>
      <App><main style={{ maxWidth: 1068, padding: 16, margin: '0 auto' }}>
        {confirmed ? <TableOrderView orderId="fixture" branchId="fixture" onClose={() => {}} onTableUpdated={() => {}} />
          : <TakeOrder orderType="DineIn" existingOrder={order}
            table={{ id: 'table', code: 'Mesa 22', capacity: 4, isActive: true } as RestaurantTableDto}
            onClose={() => { document.body.dataset.saved = 'yes'; }} onConfirm={() => {}} />}
      </main></App>
    </AuthContext.Provider>
  </ConfigProvider>,
);
