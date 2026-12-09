import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { AuthContext } from '../../src/context/auth-context';
import { grimorioAppTheme } from '../../src/theme/grimorioTheme';
import EmployeeList from '../../src/components/Employees/EmployeeList';
import EmployeeDetail from '../../src/components/Employees/EmployeeDetail';
import PositionList from '../../src/components/Positions/PositionList';
import { MonthlySchedule } from '../../src/components/Scheduling/MonthlySchedule';
import { PayrollSummary } from '../../src/components/Payroll/PayrollSummary';
import { KioskManagement } from '../../src/components/Attendance/KioskManagement';

dayjs.extend(utc); dayjs.extend(timezone);
const view = new URLSearchParams(location.search).get('view');
createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={grimorioAppTheme}><AuthContext.Provider value={{
    user: null, token: null, branchId: 'fixture', loading: false, mustChangePassword: false,
    userPermissions: [], userRoles: [], login: () => {}, logout: () => {}, hasPermission: () => true,
  }}><App>{view === 'detail' ? <EmployeeDetail employeeId="person-0" onSaved={() => {}} onCancel={() => {}} />
    : view === 'positions' ? <PositionList /> : view === 'schedule' ? <MonthlySchedule />
    : view === 'payroll' ? <PayrollSummary /> : view === 'kiosks' ? <KioskManagement />
    : <EmployeeList onViewEmployee={id => { document.body.dataset.selectedEmployee = id; }} />}</App></AuthContext.Provider></ConfigProvider>,
);
