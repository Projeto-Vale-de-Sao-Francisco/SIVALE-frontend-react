// Estimativa da qualidade da uva a partir de uma amostra digitada (POST /ia/qualidade-uva).
import { useState } from 'react';
import { useApp } from '../state/store.jsx';
import { Icon } from '../components/ui/index.jsx';
import { f1 } from '../lib/format.js';

const CATEGORIA = { Low: 'Baixa', Medium: 'Média', High: 'Alta', Premium: 'Premium' };
const FIELDS = [
  ['variety', 'Variedade *', 'Thompson'], ['ph', 'pH *', '3,5'], ['brix', 'Açúcar (°Brix) *', '18'], ['berry', 'Tamanho da baga (mm) *', '16'],
  ['cluster', 'Peso do cacho (g)', 'Opcional'], ['sun', 'Horas de sol', 'Opcional'], ['soil', 'Umidade do solo (%)', 'Opcional'], ['rain', 'Chuva (mm)', 'Opcional']
];

export default function GrapeQuality() {
  const { S, api } = useApp();
  const [form, setForm] = useState({});
  const [state, setState] = useState({});
  // a estimativa é um POST de inferência: negado ao visitante
  const allowed = !!(S.user && !S.user.visitante && (S.user.acessoGlobal || (S.user.permissoesGlobais || []).includes('ia:qualidade-uva')));
  if (!allowed) return null;
  const submit = e => {
    e.preventDefault();
    setState({ busy: true });
    api.ia.qualidadeUva(form).then(result => setState({ result }), err => setState({ error: err.message || 'Não foi possível estimar.' }));
  };
  return (
    <div className="card pad" style={{ gap: 12 }}>
      <div className="tblock"><h3 className="ttl">Qualidade da uva · estimativa do modelo</h3><span className="sub">Informe os dados de uma amostra. O resultado é uma estimativa do modelo, não uma análise laboratorial, e não é gravado.</span></div>
      <form className="form-grid" onSubmit={submit}>
        {FIELDS.map(([k, label, ph]) => (
          <label key={k} className="field">{label}
            <input value={form[k] || ''} onChange={e => { const v = e.target.value; setForm(f => ({ ...f, [k]: v })); }} placeholder={ph} inputMode={k === 'variety' ? 'text' : 'decimal'} autoComplete="off" />
          </label>
        ))}
        <button type="submit" hidden />
      </form>
      {state.error && <span className="notice err" style={{ padding: '8px 10px', fontSize: 12.5 }}>{state.error}</span>}
      {state.result && (
        <div className="ai-box">
          <span className="row" style={{ alignSelf: 'flex-start', gap: 6, fontSize: 12, fontWeight: 600 }}><span className="ai-tag">IA</span>Estimativa</span>
          <span style={{ fontSize: 20, fontWeight: 600 }}>Qualidade {CATEGORIA[state.result.categoria] || state.result.categoria}</span>
          <span style={{ fontSize: 13, opacity: 0.8 }}>Pontuação {f1(state.result.score, 2)} · não substitui análise laboratorial</span>
        </div>
      )}
      <div className="between wrap" style={{ gap: 12 }}>
        <span className="sub">Campos com * são obrigatórios.</span>
        <button className="btn btn-green" onClick={submit} disabled={state.busy}><Icon n="auto_awesome" />{state.busy ? 'Estimando…' : 'Estimar qualidade'}</button>
      </div>
    </div>
  );
}
