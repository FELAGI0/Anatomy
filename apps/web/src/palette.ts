// Tissue palette. Ids match pipeline/03_export.py TISSUES.
export type Tissue = {
  id: number;
  key: string;
  ru: string;
  color: string; // hex
  opacity?: number;
};

export const TISSUES: Tissue[] = [
  { id: 1, key: 'Bone', ru: 'Кость', color: '#e7dcc6' },
  { id: 2, key: 'Cartilage', ru: 'Хрящ', color: '#a7c6d6' },
  { id: 3, key: 'Teeth', ru: 'Зубы', color: '#f4f1e6' },
  { id: 4, key: 'Ligament', ru: 'Связка', color: '#cfd9b4' },
  { id: 5, key: 'Muscles', ru: 'Мышца', color: '#b04a3f' },
  { id: 6, key: 'Muscular origin', ru: 'Начало мышцы', color: '#c25a4c' },
  { id: 7, key: 'Muscular ending', ru: 'Прикрепление', color: '#9d4136' },
  { id: 8, key: 'Artery', ru: 'Артерия', color: '#c03a2b' },
  { id: 9, key: 'Vein', ru: 'Вена', color: '#3f6ea8' },
  { id: 10, key: 'Nerve', ru: 'Нерв', color: '#e6c245' },
  { id: 11, key: 'Brain', ru: 'Головной мозг', color: '#d7b6a8' },
  { id: 12, key: 'Nucleus', ru: 'Ядро', color: '#9a7aa8' },
  { id: 13, key: 'White matter', ru: 'Белое вещество', color: '#efe7de' },
  { id: 14, key: 'Cerebellum', ru: 'Мозжечок', color: '#c8a598' },
  { id: 15, key: 'LCR', ru: 'Ликвор', color: '#a9d8e8', opacity: 0.5 },
  { id: 16, key: 'Organ', ru: 'Орган', color: '#b06a5d' },
  { id: 17, key: 'Mucosa', ru: 'Слизистая', color: '#d98c8c' },
  { id: 18, key: 'Gland', ru: 'Железа', color: '#c98f4e' },
  { id: 19, key: 'Intestine', ru: 'Кишечник', color: '#c98b6b' },
  { id: 20, key: 'Lung', ru: 'Лёгкое', color: '#d9a7a7' },
  { id: 21, key: 'Bronchi', ru: 'Бронхи', color: '#c8b7a8' },
  { id: 22, key: 'Ductus', ru: 'Проток', color: '#b8a06a' },
  { id: 23, key: 'Peritoneum', ru: 'Брюшина', color: '#d8c8b8', opacity: 0.45 },
  { id: 24, key: 'Skin', ru: 'Кожа', color: '#e0bda8' },
  { id: 25, key: 'Skin-in', ru: 'Кожа (внутр.)', color: '#d3a892' },
  { id: 26, key: 'Eye', ru: 'Глаз', color: '#eef0f0' },
  { id: 27, key: 'Cornea', ru: 'Роговица', color: '#cfe8f0', opacity: 0.6 },
  { id: 28, key: 'Black', ru: 'Пигмент', color: '#262626' },
  { id: 29, key: 'Default', ru: 'Прочее', color: '#a9a9a9' },
  { id: 30, key: 'Movement', ru: 'Движение', color: '#7a7a7a' },
  { id: 31, key: 'Direction', ru: 'Направление', color: '#7a7a7a' },
  { id: 32, key: 'Planes', ru: 'Плоскости', color: '#5f7a9a' },
];

export const TISSUE_BY_KEY = new Map(TISSUES.map((t) => [t.key, t]));
export const TISSUE_BY_ID = new Map(TISSUES.map((t) => [t.id, t]));

export function tissueOf(id: number): Tissue {
  return TISSUE_BY_ID.get(id) ?? TISSUES[28];
}

// Anatomical systems shown in the sidebar.
export type SystemDef = { id: string; file: string; ru: string; short: string; defaultOn: boolean };

export const SYSTEMS: SystemDef[] = [
  { id: 'skeleton', file: 'skeleton.glb', ru: 'Скелет', short: 'Кости', defaultOn: true },
  { id: 'joints', file: 'joints.glb', ru: 'Соединения костей', short: 'Связки, суставы', defaultOn: false },
  { id: 'muscles', file: 'muscles.glb', ru: 'Мышцы', short: 'Мышцы', defaultOn: false },
  { id: 'insertions', file: 'insertions.glb', ru: 'Места прикрепления', short: 'Прикрепления', defaultOn: false },
  { id: 'vessels', file: 'vessels.glb', ru: 'Сосуды', short: 'Артерии, вены', defaultOn: false },
  { id: 'nervous', file: 'nervous.glb', ru: 'Нервная система', short: 'Нервы, мозг', defaultOn: false },
  { id: 'viscera', file: 'viscera.glb', ru: 'Внутренние органы', short: 'Органы', defaultOn: false },
  { id: 'regions', file: 'regions.glb', ru: 'Области тела и кожа', short: 'Кожа', defaultOn: false },
];
