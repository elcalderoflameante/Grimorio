import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import UserList from '../../src/components/Users/UserList';
import RoleList from '../../src/components/Roles/RoleList';
import PermissionList from '../../src/components/Permissions/PermissionList';
import { BranchConfigurationForm } from '../../src/components/Branches/BranchConfigurationForm';

dayjs.extend(utc);
dayjs.extend(timezone);
const query = new URLSearchParams(location.search);
const view = query.get('view');
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}><AuthContext.Provider value={{
    user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
    userPermissions: [], userRoles: ['Administrador'], login: () => {}, logout: () => {},
    hasPermission: permission => !query.has('readonly') || permission.endsWith('.View'),
  }}><App>{view === 'roles' ? <RoleList /> : view === 'permissions' ? <PermissionList />
    : view === 'branch' ? <BranchConfigurationForm /> : <UserList />}</App></AuthContext.Provider></ConfigProvider>,
);
