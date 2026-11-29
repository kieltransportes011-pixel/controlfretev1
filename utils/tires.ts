// Controle de pneus: quanto cada pneu já rodou e quando pede rodízio ou troca.
export const DEFAULT_ROTATION_KM = 20000;  // rodízio a cada 20 mil km (ajustável no código)
export const DEFAULT_LIFE_KM = 120000;     // vida útil estimada de um pneu de caminhão

export interface TireLike { installed_km: number; status: 'em_uso' | 'estoque' | 'descartado'; last_rotation_km?: number | null; }

export const tireInfo = (t: TireLike, vehicleKm: number, rotationKm = DEFAULT_ROTATION_KM, lifeKm = DEFAULT_LIFE_KM) => {
  if (t.status !== 'em_uso') return { kmRun: 0, kmSinceRotation: 0, needsRotation: false, lifeUsedPct: 0, nearEndOfLife: false };
  const kmRun = Math.max(0, vehicleKm - t.installed_km);
  const kmSinceRotation = Math.max(0, vehicleKm - (t.last_rotation_km ?? t.installed_km));
  const lifeUsedPct = Math.min(100, Math.round((kmRun / lifeKm) * 100));
  return { kmRun, kmSinceRotation, needsRotation: kmSinceRotation >= rotationKm, lifeUsedPct, nearEndOfLife: lifeUsedPct >= 90 };
};

export const TIRE_POSITIONS = [
  '1º eixo esquerdo', '1º eixo direito',
  '2º eixo esquerdo externo', '2º eixo esquerdo interno', '2º eixo direito interno', '2º eixo direito externo',
  '3º eixo esquerdo externo', '3º eixo esquerdo interno', '3º eixo direito interno', '3º eixo direito externo',
  'Estepe',
];
