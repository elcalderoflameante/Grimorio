import { useState } from 'react';
import { Empty, Select } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { ShiftAssignmentDto } from '../../types';

interface Props {
  days: { date: Dayjs; dayShifts: ShiftAssignmentDto[] }[];
  onSelect: (shift: ShiftAssignmentDto) => void;
}

export function ScheduleAgenda({ days, onSelect }: Props) {
  const [selected, setSelected] = useState(dayjs().format('YYYY-MM-DD'));
  const current = days.find(day => day.date.format('YYYY-MM-DD') === selected) ?? days[0];
  return <div className="schedule-agenda">
    <Select aria-label="Dia de agenda" value={current?.date.format('YYYY-MM-DD')} onChange={setSelected}
      options={days.map(day => ({ value: day.date.format('YYYY-MM-DD'), label: day.date.format('dddd DD/MM/YYYY') }))} />
    {current && <section className="schedule-agenda-day" aria-label={current.date.format('DD/MM/YYYY')}>
      <h4>{current.date.format('dddd DD/MM/YYYY')}</h4>
      {current.dayShifts.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Sin turnos registrados" />
        : [...current.dayShifts].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.employeeName.localeCompare(b.employeeName, 'es')).map(shift =>
          <button className="schedule-agenda-shift" type="button" key={shift.id} onClick={() => onSelect(shift)}>
            <strong>{shift.startTime.substring(0, 5)} - {shift.endTime.substring(0, 5)}</strong>
            <span className="personal-name">{shift.employeeName}</span>
            <span className="personal-meta">{shift.workAreaName} / {shift.workRoleName}</span>
          </button>)}
    </section>}
  </div>;
}
