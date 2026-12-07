import { useEffect, useMemo, useState } from 'react';
import api from '../../api/client';
import { formatDateOnly, formatTimeOnly } from '../../utils/format';
import { useNotify } from '../../hooks/useNotify';
import { apiErrorMessage } from '../../utils/apiError';
import AlertBanner from '../../components/AlertBanner';
import { useConfirm } from '../../context/ConfirmContext';
import { extractApiItems } from '../../utils/calculations';
import FinHero from '../../components/finances/FinHero';
import PersonCell from '../../components/ui/PersonCell';

const toH = (t) => {
  const m = String(t || '').match(/(\d{2}):(\d{2})/);
  return m ? parseInt(m[1], 10) + parseInt(m[2], 10) / 60 : null;
};
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Barre 0 h → 24 h ; un créneau de nuit (fin < début) est dessiné en deux morceaux. */
function ShiftBar({ start, end }) {
  const a = toH(start);
  const b = toH(end);
  if (a == null || b == null) return null;
  const segs = b > a ? [[a, b]] : [[a, 24], [0, b]];
  return (
    <span className="shift-bar" aria-hidden>
      {segs.map(([x, y]) => (
        <i key={`${x}-${y}`} style={{ left: `${(x / 24) * 100}%`, width: `${((y - x) / 24) * 100}%` }} />
      ))}
      <b style={{ left: '50%' }} />
    </span>
  );
}

export default function Plannings() {
  const [list, setList] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [form, setForm] = useState({ employee_id: '', schedule_date: '', start_time: '08:00', end_time: '17:00', notes: '' });
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const notify = useNotify();
  const confirm = useConfirm();

  const load = () => api.get('/employees/schedules').then((r) => setList(r.data)).catch((e) => {
    setError(apiErrorMessage(e, 'Impossible de charger les plannings'));
  });

  useEffect(() => {
    load();
    api.get('/employees').then((r) => setEmployees(extractApiItems(r.data))).catch(() => {});
  }, []);

  const today = localDay();
  const stats = useMemo(() => {
    const day = (s) => String(s.schedule_date || '').slice(0, 10);
    const todayRows = list.filter((s) => day(s) === today);
    return {
      today: new Set(todayRows.map((s) => s.employee_id)).size,
      upcoming: list.filter((s) => day(s) > today).length,
      hours: todayRows.reduce((a, s) => {
        const x = toH(s.start_time); const y = toH(s.end_time);
        if (x == null || y == null) return a;
        return a + (y > x ? y - x : 24 - x + y);
      }, 0),
    };
  }, [list, today]);

  const save = async () => {
    setError('');
    if (!form.employee_id) { setError('Sélectionnez un employé'); return; }
    if (!form.schedule_date) { setError('Saisissez une date'); return; }
    const emp = employees.find((e) => String(e.id) === String(form.employee_id));
    const ok = await confirm({
      title: 'Enregistrer le planning',
      message: emp
        ? `Ajouter un créneau pour ${emp.name} le ${form.schedule_date} ?`
        : 'Enregistrer ce planning ?',
      confirmLabel: 'Enregistrer',
    });
    if (!ok) return;
    try {
      await api.post('/employees/schedules', form);
      notify.success('Planning enregistré');
      setShowForm(false);
      load();
    } catch (e) {
      setError(apiErrorMessage(e, 'Impossible d\'enregistrer le planning'));
    }
  };

  return (
    <div className="card table-main">
      <FinHero
        eyebrow="Plannings · aujourd'hui"
        value={stats.today}
        unit={`personne${stats.today > 1 ? 's' : ''} en poste`}
        sub={`${Math.round(stats.hours)} h de présence prévues aujourd'hui`}
        chips={[{ label: 'Créneaux à venir', value: stats.upcoming }]}
        aside={<button type="button" className="btn btn-accent" onClick={() => setShowForm(true)}>+ Ajouter</button>}
      />
      {error && <AlertBanner message={error} onClose={() => setError('')} />}
      {showForm && (
        <div className="inline-form-panel">
          <div className="inline-form-grid form-compact">
            <div className="form-group">
              <label>Employé</label>
              <select value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
                <option value="">—</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label>Date</label><input type="date" value={form.schedule_date} onChange={(e) => setForm({ ...form, schedule_date: e.target.value })} /></div>
            <div className="form-group"><label>Début</label><input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} /></div>
            <div className="form-group"><label>Fin</label><input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} /></div>
          </div>
          <div className="btn-group">
            <button type="button" className="btn btn-primary" onClick={save}>Enregistrer</button>
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Annuler</button>
          </div>
        </div>
      )}
      <div className="bmb-data-table-wrap table-scroll">
        <table className="bmb-data-table table-full">
          <thead><tr><th>Employé</th><th>Date</th><th>Créneau</th><th className="shift-col">0 h — 12 h — 24 h</th><th>Notes</th></tr></thead>
          <tbody>
            {list.length === 0 ? (
              <tr><td colSpan={5} className="table-empty">Aucun planning</td></tr>
            ) : list.map((s) => (
              <tr key={s.id} className={String(s.schedule_date || '').slice(0, 10) === today ? 'is-today' : undefined}>
                <td><PersonCell name={s.name} /></td>
                <td>{String(s.schedule_date || '').slice(0, 10) === today ? <span className="badge badge-success">Aujourd&apos;hui</span> : formatDateOnly(s.schedule_date)}</td>
                <td className="col-num" style={{ textAlign: 'left' }}>{formatTimeOnly(s.start_time)} – {formatTimeOnly(s.end_time)}</td>
                <td className="shift-col"><ShiftBar start={s.start_time} end={s.end_time} /></td>
                <td>{s.notes || '—'}</td>
              </tr>
            ))}
          </tbody>
          {list.length > 0 && (
            <tfoot>
              <tr className="bmb-data-table-total-row">
                <td colSpan={5}><strong>Total ({list.length} entrée{list.length > 1 ? 's' : ''})</strong></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
