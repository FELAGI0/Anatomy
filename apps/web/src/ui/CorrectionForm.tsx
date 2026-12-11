import { useState } from 'react';
import type { InstanceMeta } from '../viewer/AnatomyViewer';

type Props = {
  inst: InstanceMeta;
  onApplied: (concept: string, patch: { ru?: string; latin?: string }) => void;
};

export default function CorrectionForm({ inst, onApplied }: Props) {
  const [open, setOpen] = useState(false);
  const [ru, setRu] = useState(inst.ru ?? '');
  const [latin, setLatin] = useState(inst.latin ?? '');
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'ok' | 'err'>('idle');

  if (!open) {
    return (
      <button className="corr-toggle" onClick={() => { setOpen(true); setRu(inst.ru ?? ''); setLatin(inst.latin ?? ''); setStatus('idle'); }}>
        ✎ Предложить правку
      </button>
    );
  }

  const submit = async () => {
    setStatus('sending');
    const patches: { field: 'ru' | 'latin'; value: string }[] = [];
    if (ru.trim() && ru.trim() !== (inst.ru ?? '')) patches.push({ field: 'ru', value: ru.trim() });
    if (latin.trim() && latin.trim() !== (inst.latin ?? '')) patches.push({ field: 'latin', value: latin.trim() });

    if (!patches.length) {
      setStatus('ok');
      return;
    }

    try {
      for (const p of patches) {
        const res = await fetch('/api/corrections', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ concept: inst.concept, field: p.field, value: p.value, comment: comment.trim() }),
        });
        if (!res.ok) throw new Error('bad response');
      }
      const patch: { ru?: string; latin?: string } = {};
      for (const p of patches) patch[p.field] = p.value;
      onApplied(inst.concept, patch);
      setStatus('ok');
      setComment('');
    } catch {
      setStatus('err');
    }
  };

  return (
    <div className="corr-form">
      <label>
        <span>Русское название</span>
        <input value={ru} onChange={(e) => setRu(e.target.value)} placeholder="например: Лопатка" />
      </label>
      <label>
        <span>Латинское название</span>
        <input value={latin} onChange={(e) => setLatin(e.target.value)} placeholder="например: Scapula" />
      </label>
      <label>
        <span>Комментарий (необязательно)</span>
        <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="что не так и почему" />
      </label>
      <div className="corr-actions">
        <button className="primary" onClick={submit} disabled={status === 'sending'}>
          {status === 'sending' ? 'Отправляю…' : 'Сохранить правку'}
        </button>
        <button className="ghost" onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
      {status === 'ok' && <div className="corr-note ok">Правка сохранена — она уже видна в атласе</div>}
      {status === 'err' && <div className="corr-note err">Не удалось сохранить: сервер правок недоступен</div>}
    </div>
  );
}
