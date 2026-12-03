// Anzeigenamen zu den internen Fahrzeugkennungen der Spieldateien.
const NAMES = {
  SKYLINE: 'Nissan Skyline GT-R R34', SUPRA: 'Toyota Supra', RX7: 'Mazda RX-7', CIVIC: 'Honda Civic Si',
  LANCEREVO8: 'Mitsubishi Lancer Evolution VIII', MUSTANGGT: 'Ford Mustang GT', PEUGOT: 'Peugeot 206',
  COROLLA: 'Toyota Corolla GT-S (AE86)', '350Z': 'Nissan 350Z', IMPREZAWRX: 'Subaru Impreza WRX STI', RSX: 'Acura RSX',
  GTO: 'Pontiac GTO', FOCUS: 'Ford Focus', '240SX': 'Nissan 240SX', MIATA: 'Mazda Miata MX-5', PEUGOT106: 'Peugeot 106',
  CORSA: 'Vauxhall Corsa', HUMMER: 'Hummer H2', NAVIGATOR: 'Lincoln Navigator', ESCALADE: 'Cadillac Escalade',
  TIBURON: 'Hyundai Tiburon', SENTRA: 'Nissan Sentra', CELICA: 'Toyota Celica', IS300: 'Lexus IS300', GOLF: 'Volkswagen Golf',
  A3: 'Audi A3', ECLIPSE: 'Mitsubishi Eclipse', TT: 'Audi TT', RX8: 'Mazda RX-8', G35: 'Infiniti G35', '3000GT': 'Mitsubishi 3000GT',
};

export const carName = (car) => NAMES[car.id] ?? `${car.maker} ${car.id}`;
