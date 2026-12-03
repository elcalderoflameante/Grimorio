import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App, Button, Space } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import TableRequestAlerts from '../../src/components/POS/TableRequestAlerts';
import WalkieTalkie from '../../src/components/Voice/WalkieTalkie';

dayjs.extend(utc); dayjs.extend(timezone);
function Harness() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [allowed, setAllowed] = useState(true);
  const [branchId, setBranchId] = useState('11111111-1111-4111-8111-111111111111');
  return <AuthContext.Provider value={{ user: null, token: loggedIn ? `token-${branchId}` : null,
    branchId: loggedIn ? branchId : null, loading: false, mustChangePassword: false, userPermissions: [], userRoles: [],
    login: () => {}, logout: () => {}, hasPermission: () => allowed,
  }}><App><Space wrap>
    <Button onClick={() => setLoggedIn(true)}>Entrar</Button>
    <Button onClick={() => setLoggedIn(false)}>Salir</Button>
    <Button data-unlock-audio onClick={() => {}}>Interaccion</Button>
    <Button onClick={() => setBranchId('22222222-2222-4222-8222-222222222222')}>Cambiar sucursal</Button>
    <Button onClick={() => setAllowed(false)}>Sin permisos</Button>
    {loggedIn && <><WalkieTalkie /><TableRequestAlerts /></>}
  </Space></App></AuthContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Harness /></StrictMode>);
