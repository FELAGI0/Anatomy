// Generates data/terms/seed.csv: a hand-written starter glossary for bones.
// Every row is marked reviewed=false: it is a draft until a medic confirms it.
const fs = require('fs');

const ROWS = [
  // --- skull
  ['Frontal bone', 'Os frontale', 'Лобная кость'],
  ['Parietal bone', 'Os parietale', 'Теменная кость'],
  ['Occipital bone', 'Os occipitale', 'Затылочная кость'],
  ['Temporal bone', 'Os temporale', 'Височная кость'],
  ['Sphenoid bone', 'Os sphenoidale', 'Клиновидная кость'],
  ['Ethmoid bone', 'Os ethmoidale', 'Решётчатая кость'],
  ['Maxilla', 'Maxilla', 'Верхняя челюсть'],
  ['Mandible', 'Mandibula', 'Нижняя челюсть'],
  ['Zygomatic bone', 'Os zygomaticum', 'Скуловая кость'],
  ['Nasal bone', 'Os nasale', 'Носовая кость'],
  ['Lacrimal bone', 'Os lacrimale', 'Слёзная кость'],
  ['Palatine bone', 'Os palatinum', 'Нёбная кость'],
  ['Vomer', 'Vomer', 'Сошник'],
  ['Inferior nasal concha bone', 'Concha nasalis inferior', 'Нижняя носовая раковина'],
  ['Hyoid bone', 'Os hyoideum', 'Подъязычная кость'],
  ['Nasal cartilages', 'Cartilagines nasi', 'Хрящи носа'],
  ['Thyroid cartilage', 'Cartilago thyroidea', 'Щитовидный хрящ'],

  // --- shoulder girdle and arm
  ['Clavicle', 'Clavicula', 'Ключица'],
  ['Scapula', 'Scapula', 'Лопатка'],
  ['Humerus', 'Humerus', 'Плечевая кость'],
  ['Radius', 'Radius', 'Лучевая кость'],
  ['Ulna', 'Ulna', 'Локтевая кость'],
  ['Scaphoid bone', 'Os scaphoideum', 'Ладьевидная кость'],
  ['Lunate bone', 'Os lunatum', 'Полулунная кость'],
  ['Triquetrum bone', 'Os triquetrum', 'Трёхгранная кость'],
  ['Pisiform bone', 'Os pisiforme', 'Гороховидная кость'],
  ['Trapezium bone', 'Os trapezium', 'Кость-трапеция'],
  ['Trapezoid bone', 'Os trapezoideum', 'Трапециевидная кость'],
  ['Capitate bone', 'Os capitatum', 'Головчатая кость'],
  ['Hamate bone', 'Os hamatum', 'Крючковидная кость'],

  // --- spine and thorax
  ['Sacrum', 'Os sacrum', 'Крестец'],
  ['Coccyx', 'Os coccygis', 'Копчик'],
  ['Sternum', 'Sternum', 'Грудина'],
  ['Manubrium', 'Manubrium sterni', 'Рукоятка грудины'],
  ['Body of sternum', 'Corpus sterni', 'Тело грудины'],
  ['Xiphoid process', 'Processus xiphoideus', 'Мечевидный отросток'],

  // --- pelvis and leg
  ['Hip bone', 'Os coxae', 'Тазовая кость'],
  ['Femur', 'Femur', 'Бедренная кость'],
  ['Patella', 'Patella', 'Надколенник'],
  ['Tibia', 'Tibia', 'Большеберцовая кость'],
  ['Fibula', 'Fibula', 'Малоберцовая кость'],
  ['Talus', 'Talus', 'Таранная кость'],
  ['Calcaneus', 'Calcaneus', 'Пяточная кость'],
  ['Navicular bone', 'Os naviculare', 'Ладьевидная кость стопы'],
  ['Cuboid bone', 'Os cuboideum', 'Кубовидная кость'],
  ['Medial cuneiform bone', 'Os cuneiforme mediale', 'Медиальная клиновидная кость'],
  ['Intermediate cuneiform bone', 'Os cuneiforme intermedium', 'Промежуточная клиновидная кость'],
  ['Lateral cuneiform bone', 'Os cuneiforme laterale', 'Латеральная клиновидная кость'],
];

const ORD = ['1st', '2d', '3d', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
// the model uses both spellings ("2d rib" and "2nd rib")
const ORD_ALT = { '2d': '2nd', '3d': '3rd' };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

// ribs and costal cartilages
ORD.forEach((o, i) => {
  ROWS.push([`${o} rib`, `Costa ${ROMAN[i]}`, `${ROMAN[i]} ребро`]);
  ROWS.push([`${o} costal cartilage`, `Cartilago costalis ${ROMAN[i]}`, `Реберный хрящ ${ROMAN[i]}`]);
  const alt = ORD_ALT[o];
  if (alt) {
    ROWS.push([`${alt} rib`, `Costa ${ROMAN[i]}`, `${ROMAN[i]} ребро`]);
    ROWS.push([`${alt} costal cartilage`, `Cartilago costalis ${ROMAN[i]}`, `Реберный хрящ ${ROMAN[i]}`]);
  }
});

// vertebrae
ROWS.push(['C1', 'Atlas', 'Атлант (I шейный позвонок)']);
ROWS.push(['C2', 'Axis', 'Осевой позвонок (II шейный)']);
// vertebrae: keep the level in both names, otherwise every click shows the same label
const ROMAN_N = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
for (let i = 3; i <= 7; i++) ROWS.push([`C${i}`, `Vertebra cervicalis ${ROMAN_N[i]}`, `Шейный позвонок ${ROMAN_N[i]}`]);
for (let i = 1; i <= 12; i++) ROWS.push([`T${i}`, `Vertebra thoracica ${ROMAN_N[i]}`, `Грудной позвонок ${ROMAN_N[i]}`]);
for (let i = 1; i <= 5; i++) ROWS.push([`L${i}`, `Vertebra lumbalis ${ROMAN_N[i]}`, `Поясничный позвонок ${ROMAN_N[i]}`]);

// metacarpals / metatarsals
const MORD = ['1st', '2d', '3d', '4th', '5th'];
const MR = ['I', 'II', 'III', 'IV', 'V'];
MORD.forEach((o, i) => {
  ROWS.push([`${o} metacarpal bone`, `Os metacarpale ${MR[i]}`, `Пястная кость ${MR[i]}`]);
  ROWS.push([`${o} metatarsal bone`, `Os metatarsale ${MR[i]}`, `Плюсневая кость ${MR[i]}`]);
  const alt = ORD_ALT[o];
  if (alt) {
    ROWS.push([`${alt} metacarpal bone`, `Os metacarpale ${MR[i]}`, `Пястная кость ${MR[i]}`]);
    ROWS.push([`${alt} metatarsal bone`, `Os metatarsale ${MR[i]}`, `Плюсневая кость ${MR[i]}`]);
  }
});

// teeth (FDI two-digit notation used by the source names)
const TEETH = [
  ['Upper medial incisor', 'Dens incisivus medialis superior', 'Медиальный верхний резец'],
  ['Upper lateral incisor', 'Dens incisivus lateralis superior', 'Латеральный верхний резец'],
  ['Upper canine', 'Dens caninus superior', 'Верхний клык'],
  ['Upper first premolar', 'Dens praemolaris primus superior', 'Первый верхний премоляр'],
  ['Upper second premolar', 'Dens praemolaris secundus superior', 'Второй верхний премоляр'],
  ['Upper first molar', 'Dens molaris primus superior', 'Первый верхний моляр'],
  ['Upper second molar', 'Dens molaris secundus superior', 'Второй верхний моляр'],
  ['Lower medial incisor', 'Dens incisivus medialis inferior', 'Медиальный нижний резец'],
  ['Lower lateral incisor', 'Dens incisivus lateralis inferior', 'Латеральный нижний резец'],
  ['Lower canine', 'Dens caninus inferior', 'Нижний клык'],
  ['Lower first premolar', 'Dens praemolaris primus inferior', 'Первый нижний премоляр'],
  ['Lower second premolar', 'Dens praemolaris secundus inferior', 'Второй нижний премоляр'],
  ['Lower first molar', 'Dens molaris primus inferior', 'Первый нижний моляр'],
  ['Lower second molar', 'Dens molaris secundus inferior', 'Второй нижний моляр'],
];
const UPPER_FDI = [11, 12, 13, 14, 15, 16, 17];
const LOWER_FDI = [31, 32, 33, 34, 35, 36, 37];
for (let i = 0; i < 7; i++) {
  const [en, la, ru] = TEETH[i];
  ROWS.push([`${UPPER_FDI[i]}-${en}`, la, ru]);
}
for (let i = 0; i < 7; i++) {
  const [en, la, ru] = TEETH[7 + i];
  ROWS.push([`${LOWER_FDI[i]}-${en}`, la, ru]);
}

const lines = ['concept;latin;ru;ta2;source;reviewed'];
for (const [c, l, r] of ROWS) lines.push(`${c};${l};${r};;seed-draft;false`);

fs.mkdirSync('D:/Anatomi/data/terms', { recursive: true });
fs.writeFileSync('D:/Anatomi/data/terms/_seed.csv', lines.join('\n') + '\n', 'utf8');
console.log('rows', ROWS.length);
